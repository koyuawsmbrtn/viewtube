#!/bin/sh
set -e

if [ "$VIEWTUBE_IPV6_ROTATION" = "1" ] && [ -z "$VIEWTUBE_PROXY" ]; then
	if [ -z "$VIEWTUBE_IPV6_PREFIX" ]; then
		ip6=$(curl -6 -fsS --max-time 10 https://ifconfig.me/ip || true)
		case "$ip6" in
			*:*) VIEWTUBE_IPV6_PREFIX=$(node -e 'const [h,t=""]=process.argv[1].split("::");const a=h?h.split(":"):[];const b=t?t.split(":"):[];const g=process.argv[1].includes("::")?[...a,...Array(8-a.length-b.length).fill("0"),...b]:a;console.log(g.slice(0,4).join(":")+"::/64")' "$ip6") ;;
			*) echo "[entrypoint] no public IPv6 address found, rotation stays off" ;;
		esac
	fi
	if [ -n "$VIEWTUBE_IPV6_PREFIX" ]; then
		if [ "$(cat /proc/sys/net/ipv6/ip_nonlocal_bind 2>/dev/null)" != "1" ]; then
			echo 1 > /proc/sys/net/ipv6/ip_nonlocal_bind 2>/dev/null || echo "[entrypoint] net.ipv6.ip_nonlocal_bind is 0 and cannot be changed from here; set it to 1 on the host"
		fi
		if ip -6 route replace local "$VIEWTUBE_IPV6_PREFIX" dev lo 2>/dev/null; then
			echo "[entrypoint] $VIEWTUBE_IPV6_PREFIX is now usable as source addresses"
			export VIEWTUBE_IPV6_PREFIX
		else
			echo "[entrypoint] could not add the local route for $VIEWTUBE_IPV6_PREFIX (needs network_mode host and NET_ADMIN), rotation stays off"
			unset VIEWTUBE_IPV6_PREFIX
			export VIEWTUBE_IPV6_ROTATION=0
		fi
	fi
fi

chown node:node /data
exec su-exec node "$@"
