@echo off
title NISSEI Portal Operativo - Servidor Local + Cloudflare Tunnel
cd /d "%~dp0"
echo Iniciando NISSEI Portal Operativo + Base de Datos MariaDB + Cloudflare Tunnel...
node scripts/start-portal-tunnel.mjs
pause
