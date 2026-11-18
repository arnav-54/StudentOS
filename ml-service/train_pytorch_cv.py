"""
PyTorch Match Classifier vs Logistic Regression (5-Fold Stratified Cross-Validation)
Uses the exact same 4 engineered features:
  1. cosine_similarity
  2. dot_product
  3. l2_distance
  4. jaccard (lexical token overlap)
"""
import os
import sys
import random
import numpy as np
import torch
import torch.nn as nn
from sklearn.model_selection import StratifiedKFold
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, roc_auc_score

# Ensure ml-service root is in sys.path so we can reuse existing modules without modifying them
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from embeddings import EmbeddingEngine
from matcher import SemanticMatcher
from notebooks.generate_notebook import PAIRS


def set_seed(seed: int = 42):
    """Fix random seeds for reproducible 5-fold results."""
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)


def build_feature_matrix():
    """Extract the 4 features for all 50 pairs."""
    features = []
    labels = []

    for resume_text, target_job, is_match in PAIRS:
        cand_vec = EmbeddingEngine.embed_text(resume_text)
        job_vec = EmbeddingEngine.embed_text(target_job)
        metrics = SemanticMatcher.calculate_metrics(cand_vec, job_vec)

        w_cand = set(resume_text.lower().split())
        w_job = set(target_job.lower().split())
        jaccard = len(w_cand.intersection(w_job)) / max(1, len(w_cand.union(w_job)))

        features.append([
            metrics["cosine_similarity"],
            metrics["dot_product"],
            metrics["l2_distance"],
            round(jaccard, 4),
        ])
        labels.append(is_match)

    return np.array(features, dtype=np.float32), np.array(labels, dtype=np.int64)


class PyTorchMatchClassifier(nn.Module):
    """Lightweight MLP for binary match classification on 4 tabular features."""

    def __init__(self, input_dim: int = 4):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(input_dim, 16),
            nn.ReLU(),
            nn.Dropout(0.2),
            nn.Linear(16, 1),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x)  # Returns raw logits (passed to BCEWithLogitsLoss)


def train_pytorch_fold(X_train: np.ndarray, y_train: np.ndarray, epochs: int = 120, lr: float = 0.01):
    """Train the PyTorch model on a single CV fold."""
    model = PyTorchMatchClassifier(input_dim=X_train.shape[1])
    criterion = nn.BCEWithLogitsLoss()
    optimizer = torch.optim.Adam(model.parameters(), lr=lr, weight_decay=1e-4)

    X_tensor = torch.tensor(X_train, dtype=torch.float32)
    y_tensor = torch.tensor(y_train, dtype=torch.float32).unsqueeze(1)

    model.train()
    for epoch in range(epochs):
        optimizer.zero_grad()              # 1. Clear old gradients
        logits = model(X_tensor)           # 2. Forward pass -> raw logits
        loss = criterion(logits, y_tensor) # 3. Compute binary cross-entropy loss
        loss.backward()                    # 4. Backward pass -> compute gradients
        optimizer.step()                   # 5. Update weights using Adam

    return model


def evaluate_pytorch_fold(model: nn.Module, X_val: np.ndarray, y_val: np.ndarray):
    """Evaluate trained PyTorch model on validation fold."""
    model.eval()
    X_tensor = torch.tensor(X_val, dtype=torch.float32)
    with torch.no_grad():
        logits = model(X_tensor)
        probs = torch.sigmoid(logits).squeeze(1).numpy()
    preds = (probs >= 0.5).astype(int)

    return {
        "accuracy": accuracy_score(y_val, preds),
        "f1": f1_score(y_val, preds, zero_division=0),
        "roc_auc": roc_auc_score(y_val, probs),
    }


def run_5fold_comparison():
    set_seed(42)
    print("Extracting 4 features for 50 pairs...")
    X, y = build_feature_matrix()
    print(f"Feature Matrix Shape: {X.shape}, Positive: {int(y.sum())}, Negative: {int(len(y) - y.sum())}\n")

    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)

    pt_metrics = {"accuracy": [], "f1": [], "roc_auc": []}
    lr_metrics = {"accuracy": [], "f1": [], "roc_auc": []}

    for fold, (train_idx, val_idx) in enumerate(skf.split(X, y), start=1):
        # Fit scaler ONLY on training fold to prevent data leakage
        scaler = StandardScaler()
        X_train = scaler.fit_transform(X[train_idx])
        X_val = scaler.transform(X[val_idx])
        y_train, y_val = y[train_idx], y[val_idx]

        # 1. PyTorch Classifier
        torch.manual_seed(42 + fold)
        pt_model = train_pytorch_fold(X_train, y_train)
        pt_res = evaluate_pytorch_fold(pt_model, X_val, y_val)

        # 2. Logistic Regression Baseline
        lr_model = LogisticRegression(max_iter=1000, random_state=42)
        lr_model.fit(X_train, y_train)
        lr_probs = lr_model.predict_proba(X_val)[:, 1]
        lr_preds = lr_model.predict(X_val)
        lr_res = {
            "accuracy": accuracy_score(y_val, lr_preds),
            "f1": f1_score(y_val, lr_preds, zero_division=0),
            "roc_auc": roc_auc_score(y_val, lr_probs),
        }

        for k in pt_metrics:
            pt_metrics[k].append(pt_res[k])
            lr_metrics[k].append(lr_res[k])

        print(
            f"Fold {fold} | PyTorch -> Acc: {pt_res['accuracy']:.3f}, F1: {pt_res['f1']:.3f}, AUC: {pt_res['roc_auc']:.3f} "
            f"| LogReg -> Acc: {lr_res['accuracy']:.3f}, F1: {lr_res['f1']:.3f}, AUC: {lr_res['roc_auc']:.3f}"
        )

    print("\n================ 5-FOLD CV SUMMARY (MEAN +/- STD) ================")
    for name, m in [("PyTorch MLP      ", pt_metrics), ("Logistic Reg     ", lr_metrics)]:
        print(
            f"{name} | "
            f"Accuracy: {np.mean(m['accuracy'])*100:.2f}% (+/- {np.std(m['accuracy'])*100:.2f}%) | "
            f"F1: {np.mean(m['f1']):.4f} (+/- {np.std(m['f1']):.4f}) | "
            f"ROC-AUC: {np.mean(m['roc_auc']):.4f} (+/- {np.std(m['roc_auc']):.4f})"
        )


if __name__ == "__main__":
    run_5fold_comparison()
