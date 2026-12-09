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
