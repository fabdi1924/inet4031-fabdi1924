# REBUILD-GAPS — fresh VM rebuild (Week 13)

Following README.md and capstone/networking-cloud/NOTES.md on a new Ubuntu VM.
Each entry: what the doc said vs what was actually needed.

- README §2 clone URL has angle brackets and no .git; actual:
  git clone https://github.com/fabdi1924/inet4031-fabdi1924.git
- README §1 does not mention gh or gh auth login; a private repo needs
  sudo apt install -y gh && gh auth login before cloning.
- README §1 says "Docker ... distro packages" without a command; actual:
  sudo apt install -y docker.io && sudo systemctl enable --now docker &&
  sudo usermod -aG docker $USER (then newgrp docker).
- README §1 k3s install works; kubeconfig copy needed:
  sudo cp /etc/rancher/k3s/k3s.yaml $HOME/.kube/config; chown; export KUBECONFIG.
- README §5: sudo k3s ctr images import week-4-web:v2 fails (ctr needs a tar, not a name). Actual: docker save -o /tmp/img.tar docker.io/library/week-4-web:v2 && sudo k3s ctr images import /tmp/img.tar
- README §4: cron line uses $HOME which cron does not expand. Actual: absolute paths /home/fabdi1924/inet4031-fabdi1924 and /home/fabdi1924/deploy.log
- README §1: Helm listed as a link, not a command; helm was not installed. Actual: curl -fsSL https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash
- README §1: KUBECONFIG export is shell-only and can be empty/stale; deploy.sh then falls back to the root-only /etc/rancher/k3s/k3s.yaml and fails with permission denied. Actual: export KUBECONFIG=$HOME/.kube/config and add it to ~/.bashrc.
## db PVC: postgres could not initialize on k3s local-path
- **Symptom:** db pod stuck `0/1`, logs empty, `NO_PG_VERSION` in the data dir. Readiness probe `pg_isready` failed with "no response" then "rejecting connections" (recovery mode).
- **Cause:** k3s `local-path` volumes are hostPath-backed; the kubelet does not apply `fsGroup` ownership changes, so the `postgres` user (UID 999) could not write the mounted data dir.
- **Fix:** added an `initContainer` (`busybox`, `run_as_user = "0"`) that runs `chown -R 999:999 /var/lib/postgresql/data`, set `run_as_user = "999"` on the db pod, and changed the readiness probe from `exec pg_isready` to `tcp_socket { port = 5432 }` so postgres isn't killed while it recovers.
- **Also:** `week-4-web:v3` image was missing from k3s containerd; had to `docker tag` v2 → v3, `docker save`, and `sudo k3s ctr images import`.
- **Lesson** deleting the PVC alone did not fix it — the data dir re-enters recovery mode on restart. The initContainer + tcp probe is the actual fix.
