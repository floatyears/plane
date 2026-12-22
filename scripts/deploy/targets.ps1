# ==============================================================================
# Plane 远程部署目标主机配置区（参考 GameNexus deploy-remote.ps1 设计）
#
# 新增目标主机时，直接复制一段添加到 $Targets 数组中即可。
# 支持的 Mode（部署模式）：
#   - windows-docker : Windows Docker Desktop + 独立目录 docker-compose.deploy.yml
#   - linux-docker   : Linux Docker Compose + 独立目录 docker-compose.deploy.yml
# ==============================================================================
$script:Targets = @(
    [ordered]@{
        Key              = '115'
        Name             = '内网 115 (Windows Docker)'
        Host             = '192.168.0.115'
        User             = 'ls'
        Port             = 22
        IdentityFile     = ''                              # 可选：指定私钥路径，留空使用默认 SSH 配置
        Mode             = 'windows-docker'
        RemoteDir        = 'C:\Projects\plane'             # 远端源码、docker-compose.deploy.yml 与 .env 目录
        HttpPort         = 8081
        UseSudo          = $false
        UseProxyTunnel   = $true                           # 构建时通过 SSH 反向隧道共享本机代理
        LocalProxyPort   = 7897
        RemoteTunnelPort = 17897
        Services         = @('api', 'proxy', 'web', 'live', 'admin', 'space', 'smartsheet-sync')
        HealthUrl        = 'http://192.168.0.115:8081'
        AutoStartName    = 'PlaneAutoStart'
    }
    # --- 新增其他机器示例（取消注释并修改即可）---
    # [ordered]@{
    #     Key              = '118'
    #     Name             = '外网 118 (Linux Docker)'
    #     Host             = '118.195.222.51'
    #     User             = 'root'
    #     Port             = 22
    #     IdentityFile     = ''
    #     Mode             = 'linux-docker'
    #     RemoteDir        = '/opt/plane'
    #     HttpPort         = 8081
    #     UseSudo          = $false                        # root 填 $false；非 root 且不在 docker 组填 $true
    #     UseProxyTunnel   = $false
    #     LocalProxyPort   = 7897
    #     RemoteTunnelPort = 17897
    #     Services         = @('api', 'proxy', 'web', 'live', 'admin', 'space')
    #     HealthUrl        = 'http://118.195.222.51:8081'
    #     AutoStartName    = 'plane-stack'
    # }
)
