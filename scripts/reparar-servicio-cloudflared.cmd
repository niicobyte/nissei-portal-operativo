@echo off
title Optimizar Servicio Cloudflared a HTTP/2 (Ejecutar como Administrador)
net session >nul 2>&1
if %errorLevel% neq 0 (
  echo Solicitando permisos de Administrador para pasar el servicio Cloudflared a HTTP/2...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

echo Configurando el servicio de Windows Cloudflared en modo TCP HTTP/2 (anti-cortes Fortinet)...
sc.exe stop Cloudflared >nul 2>&1
timeout /t 2 /nobreak >nul
sc.exe config Cloudflared binPath= "\"C:\Program Files (x86)\cloudflared\cloudflared.exe\" tunnel --no-autoupdate --protocol http2 run --token-file C:\ProgramData\cloudflared\token" start= auto
sc.exe start Cloudflared
echo.
echo [OK] Servicio Cloudflared actualizado a HTTP/2 permanente con inicio automatico.
pause
