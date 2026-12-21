# dendrihop-linux
sh <<'DH'
export LC_ALL=C
test -r /proc/stat && command -v awk >/dev/null || exit 1
snapshot(){
 awk 'NR==1 {for(i=2;i<=9;i++) total+=$i; printf "%.0f %.0f ",total,$5+$6}' /proc/stat
 awk 'NR>2 && $1!="lo:" {rx+=$2; tx+=$10; n++} END{if(n)printf "%.0f %.0f",rx,tx}' /proc/net/dev
}
before=$(snapshot)
sleep 1
after=$(snapshot)
awk -v a="$before" -v b="$after" 'BEGIN{
 n=split(a,x); m=split(b,y); d=y[1]-x[1]
 if(d>0)printf "cpu=%.1f\n",100*(1-(y[2]-x[2])/d)
 if(n==4&&m==4)printf "network=%.1f KiB in / %.1f KiB out (1s)\n",(y[3]-x[3])/1024,(y[4]-x[4])/1024
}'
awk '{v[$1]=$2} END{
 if(v["MemTotal:"]&&"MemAvailable:" in v)printf "ram=%.1f\n",100*(1-v["MemAvailable:"]/v["MemTotal:"])
 if(v["SwapTotal:"])printf "swap=%.1f\n",100*(1-v["SwapFree:"]/v["SwapTotal:"])
 else print "swap=No swap configured"
}' /proc/meminfo
df -P / | awk 'NR==2 {sub(/%/,"",$5); print "disk="$5}'
awk '{print "load="$1,$2,$3}' /proc/loadavg
awk '{printf "uptime=%dd %dh %dm\n",$1/86400,$1/3600%24,$1/60%60}' /proc/uptime
echo "host=$(uname -n)"
echo "kernel=$(uname -r)"
sed -n 's/^PRETTY_NAME=//p' /etc/os-release | head -1 | sed 's/^/os=/'
ps -eo pid,pcpu,pmem,comm --sort=-pcpu | head -16 | sed 's/^/process=/'
systemctl list-units --type=service --no-pager --no-legend --plain --all | head -80 | sed 's/^/service=/'
exit 0
DH

