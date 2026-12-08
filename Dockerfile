FROM nginx:alpine
COPY css /usr/share/nginx/html/css
COPY img /usr/share/nginx/html/img
COPY js  /usr/share/nginx/html/js
COPY index.html /usr/share/nginx/html/index.html
COPY manifest.webmanifest /usr/share/nginx/html/manifest.webmanifest
COPY sw.js /usr/share/nginx/html/sw.js
EXPOSE 80
