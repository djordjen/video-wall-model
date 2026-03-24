rem rclone ls oracle-vps:Docker/management-system.me/app/public

rclone copy -P video-wall-model.html oracle-vps:Docker/management-system.me/app/public
rclone copy -P video-wall-model.css oracle-vps:Docker/management-system.me/app/public
rclone copy -P video-wall-model.js oracle-vps:Docker/management-system.me/app/public

rclone copy -P js oracle-vps:Docker/management-system.me/app/public/js
rclone copy -P jsm oracle-vps:Docker/management-system.me/app/public/jsm
