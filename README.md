# inet4031-fabdi1924 — statustracker capstone (Local VM)

Statustracker app (Flask `web` + PostgreSQL `db`) on a single-node k3s
cluster. This capstone adds autoscaling, a pod-failure/rollout drill, a PDB,
a NetworkPolicy analysis, and a memory-budget proof, all shipped via OpenTofu
and measured with k6.

## What's in here

- `week-4/` — app source (Flask `app.py`, `requirements.txt`, Dockerfile)
- `week-5/` — OpenTofu: `web.tf`, `db.tf`, `hpa.tf`, `web-pdb.tf`, `exporter.tf`
- `week-6/` — Prometheus values
- `week-7/deploy.sh` — cron that applies `week-5/` after the Deploy gate
- `week-10/run-k6.sh` — k6 runner (targets the web Service ClusterIP)
- `capstone/networking-cloud/NOTES.md` — the rebuild script (commands, in order)
- `ARCHITECTURE.md` — request trace, diagrams, "What I changed and why"
- `evidence/` — saved output for each success criterion
- `docs/qa-report-final.md` — test cases and results

## How to run this

### 1. Tools
Install: git, gh, Docker, k3s, OpenTofu, Helm, k6, cron.

```
sudo apt update
sudo apt install -y git gh docker.io cron
sudo systemctl enable --now docker
sudo usermod -aG docker $USER
newgrp docker
```

- gh: sign in before cloning (the repo is private):
  ```
  gh auth login
  ```
- k3s:
  ```
  curl -sfL https://get.k3s.io | sh -
  sudo cp /etc/rancher/k3s/k3s.yaml $HOME/.kube/config
  sudo chown $USER:$USER $HOME/.kube/config
  echo 'export KUBECONFIG=$HOME/.kube/config' >> ~/.bashrc
  source ~/.bashrc
  ```
- OpenTofu: install per https://opentofu.org/docs/intro/install/
- Helm:
  ```
  curl -fsSL https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash
  ```
- - k6 (ARM64 binary; the apt repo fails on this Ubuntu):
curl -L https://github.com/grafana/k6/releases/download/v2.4.0/k6-v2.4.0-linux-arm64.tar.gz -o /tmp/k6.tar.gz
tar -xzf /tmp/k6.tar.gz -C /tmp
sudo mv /tmp/k6-v2.4.0-linux-arm64/k6 /usr/local/bin/k6
sudo chmod +x /usr/local/bin/k6

`kubectl` comes with k3s.

### 2. Clone
```
git clone https://github.com/fabdi1924/inet4031-fabdi1924.git inet4031-fabdi1924
cd inet4031-fabdi1924
git switch master
```

### 3. Tofu init and variables
The providers are not committed (`.terraform/` is gitignored), so initialize:
```
cd week-5
tofu init
```

The four variables have no defaults. Create `week-5/terraform.tfvars`
(gitignored) with real 16+ char values:
```
postgres_user     = "statustracker"
postgres_password = "St4tusTr4cker-2026-x9"
postgres_db       = "statustracker"
flask_secret_key  = "Fl4skS3cret-2026-abc123"
```

Then validate:
```
tofu validate
cd ..
```

### 4. Deploy pipeline (cron)
`week-7/deploy.sh` applies `week-5/` when the checkout is on `master` after the
Deploy gate passes. Recreate the cron entry (every 2 minutes) with absolute
paths — cron does not expand `$HOME`:
```
( crontab -l 2>/dev/null; echo "*/2 * * * * /home/<you>/inet4031-fabdi1924/week-7/deploy.sh >> /home/<you>/deploy.log 2>&1" ) | crontab -
```
Important: `deploy.sh` only applies when the checkout is on `master`; otherwise
it logs "SKIPPED: this folder is on '<branch>', not master". Always
`git switch master && git pull` after a merge.

### 5. Build and import the web image
`web.tf` references `docker.io/library/week-4-web:v3`. Build it and import the
tar (k3s containerd does not share Docker's store; `ctr images import` takes a
file, not a tag):
```
docker build --network host -t week-4-web:v3 week-4/app/
docker save week-4-web:v3 -o /tmp/week-4-web-v3.tar
sudo k3s ctr images import /tmp/week-4-web-v3.tar
```
If you only have a v2 image built, `docker tag week-4-web:v2 week-4-web:v3`
first, then save/import.

### 6. Prometheus (monitoring)
`week-7/deploy.sh` keeps the Helm release up to date. To install it manually
the first time:
```
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm upgrade --install prometheus prometheus-community/prometheus \
  -n monitoring --create-namespace -f week-6/prometheus-values.yaml
```

### 6b. Backups (Week 9)
`week-9/backup.sh` dumps the database to `~/backups` every 5 minutes. Recreate
the backup cron line with absolute paths:
```
mkdir -p $HOME/backups
( crontab -l 2>/dev/null; echo "*/5 * * * * /home/<you>/inet4031-fabdi1924/week-9/backup.sh >> /home/<you>/backup.log 2>&1" ) | crontab -
```

### 6c. File modes (Week 8)
```
chmod 600 week-5/terraform.tfstate* ~/deploy.log ~/.deployed-commit
```

### 7. Verify the baseline
```
kubectl get nodes
kubectl get deploy,svc,pods -n default
kubectl get networkpolicy -n default
kubectl get hpa web-hpa -n default
kubectl get pdb -n default
kubectl top nodes
free -h
./week-10/run-k6.sh week-10/smoke-test.js baseline
```

### 8. Rebuild the evidence
Follow `capstone/networking-cloud/NOTES.md` §1–§8 in order. Each section has
`### Commands`, `### Observed`, and `### Errors hit`. The evidence files land in
`evidence/`.

## Success criteria and where the evidence lives

| Criterion | Evidence |
|---|---|
| C1 web autoscales under >=3x baseline | `evidence/hpa-over-time.txt`, `evidence/scaleout-k6.txt` |
| C2 pod delete + rollout under load, <1% fail | `evidence/drill-k6.txt`, `evidence/drill-timeline.txt` |
| C3 PDB + explanation | `evidence/pdb-at-start.txt`, `evidence/pdb-when-scaled.txt`, `evidence/pdb-explanation.md` |
| C4 network trace + db-clients before/after | `ARCHITECTURE.md`, `evidence/netpol-test.txt` |
| C5 memory budget <=768Mi, maxReplicas capped | `evidence/memory-budget.md` |

## Rules of the Road (summary)

- Only your own cluster/ports; k6 targets the web Service, nothing else.
- Memory limits of everything added stay under 768Mi; maxReplicas 4; db not scaled.
- Debug pods <=64Mi and deleted after use.
- No firewalld / `/etc/docker/daemon.json` changes.
- PR -> Deploy gate -> merge; never push to `master` directly.
- On the Local VM, OpenTofu ships changes via `week-7/deploy.sh`; sudo only for
  `sudo k3s ctr` and package installs.
