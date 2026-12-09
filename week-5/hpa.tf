resource "kubernetes_horizontal_pod_autoscaler_v2" "web" {
  metadata {
    name      = "web-hpa"
    namespace = "default"
  }

  spec {
    min_replicas = 2
    max_replicas = 4

    scale_target_ref {
      api_version = "apps/v1"
      kind        = "Deployment"
      name        = kubernetes_deployment_v1.web.metadata[0].name
    }

    metric {
      type = "Resource"
      resource {
        name = "cpu"
        target {
          type                = "Utilization"
          average_utilization = 60
        }
      }
    }

    behavior {
      scale_up {
        stabilization_window_seconds = 0
        select_policy                = "Max"
        policy {
          type           = "Pods"
          value          = 2
          period_seconds = 30
        }
      }
      scale_down {
        stabilization_window_seconds = 60
        select_policy                = "Min"
        policy {
          type           = "Pods"
          value          = 1
          period_seconds = 30
        }
      }
    }
  }
}
