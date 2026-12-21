@echo off
title NISSEI Portal Operativo - Actualizar Servidor Sin Corte (0ms)
cd /d "%~dp0"
echo ====================================================================
echo  ACTUALIZANDO PORTAL NISSEI EN VIVO SIN CORTAR A LOS USUARIOS (0ms)
echo ====================================================================
node scripts/smart-build.mjs
echo.
echo Listo. Esta ventana se cerrara en 4 segundos...
timeout /t 4 >nul
