rem rclone ls oracle-vps:Docker/management-system.me/app/public

rclone copyto -P video-wall-model-webgl.html oracle-vps:Docker/management-system.me/app/public/video-wall-model.html
rclone copy -P video-wall-model-webgl.css oracle-vps:Docker/management-system.me/app/public
rclone copy -P video-wall-model-webgl.js oracle-vps:Docker/management-system.me/app/public
