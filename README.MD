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

Follow these steps on a fresh Ubuntu VM. The rebuild script with exact commands
and the errors hit is `capstone/networking-cloud/NOTES.md`; this section is the
short version.

### 1. Tools
Install: k3s, OpenTofu, k6, Helm, Docker, git.
- k3s: `curl -sfL https://get.k3s.io | sh -`
- OpenTofu: install per https://opentofu.org/docs/intro/install/
- k6: install per https://k6.io/docs/get-started/installation/
- Helm: install per https://helm.sh/docs/intro/install/
- Docker and git: distro packages

`kubectl` comes with k3s. Set `KUBECONFIG=$HOME/.kube/config` (copy from
`/etc/rancher/k3s/k3s.yaml` if needed).

### 2. Clone
```
git clone <https://github.com/fabdi1924/inet4031-fabdi1924> inet4031-fabdi1924
cd inet4031-fabdi1924
git switch master
```

### 3. Tofu init
The providers are not committed (`.terraform/` is gitignored), so initialize:
```
cd week-5
tofu init
tofu validate
cd ..
```

### 4. Deploy pipeline (cron)
`week-7/deploy.sh` applies `week-5/` when the checkout is on `master` after the
Deploy gate passes. Recreate the cron entry (every 2 minutes):
```
crontab -e
# add: */2 * * * * cd $HOME/inet4031-fabdi1924 && ./week-7/deploy.sh >> $HOME/deploy.log 2>&1
```
Important: `deploy.sh` only applies when the checkout is on `master`; otherwise
it logs "SKIPPED: this folder is on '<branch>', not master". Always
`git switch master && git pull` after a merge.

### 5. Build and import the web image
The web image must exist on the node:
```
docker build --network host -t week-4-web:v2 week-4/app/
sudo k3s ctr images import week-4-web:v2
```

### 6. Prometheus (monitoring)
`week-7/deploy.sh` keeps the Helm release up to date. To install it manually
the first time:
```
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm upgrade --install prometheus prometheus-community/prometheus \
  -n monitoring --create-namespace -f week-6/prometheus-values.yaml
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
