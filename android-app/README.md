# Russo Study Beta · app de Android (APK)

Un envoltorio de [Capacitor](https://capacitorjs.com/) que abre la **beta en vivo**
(`https://ruso-de-bolsillo.netlify.app/beta/`). No lleva los archivos web
dentro: cada mejora de la beta le llega sola a quien ya instaló el APK, y la app sigue
usando el progreso de prueba (`progress_beta`), nunca el real.

## Generar el APK

1. En GitHub abre **Actions → Construir APK → Run workflow** (la rama donde esté el cambio; normalmente `beta`).
2. Espera a que termine (unos 5 a 10 minutos).
3. Entra al run terminado y baja el artifact **russo-study-beta-apk** (es un .zip con `russo-study-beta.apk`). Se guarda 30 días.

Si publicas un *release*, el workflow también adjunta el `.apk` al release.

## Instalar en Android

1. Pasa el `.apk` al teléfono (Drive, correo, cable).
2. Ábrelo. Android pedirá permitir **«Instalar apps desconocidas»** para la app desde la que lo abres (Archivos, Chrome, Drive…). Actívalo solo para instalar esto.
3. Google Play Protect puede mostrar un aviso («app no verificada»). Es normal: el APK es de depuración y no está en Play Store. Elige **Instalar de todos modos**.
4. Necesita internet para abrir. Sin conexión muestra un aviso con el botón «Reintentar».

El botón o gesto de atrás retrocede dentro de la app y solo sale desde el inicio.

## Por qué WhatsApp no deja mandar el .apk

WhatsApp (y a veces el correo) bloquea los archivos `.apk` por seguridad. Alternativas:
mandar el **.zip** del artifact (el que baja GitHub, sin descomprimir) o subir el `.apk` a
Drive y compartir el **enlace**.

## Detalles técnicos

- `capacitor.config.json`: `appId com.carkovskismind.russostudy.beta`, `server.url` de la beta, navegación permitida solo a `ruso-de-bolsillo.netlify.app` y `*.supabase.co`.
- `www/index.html`: pantalla «Sin conexión» (solo se usa si la beta no carga).
- `android/`: proyecto Android generado por `npx cap add android` y ajustado (íconos adaptativos con el icono 4.2.4 (fondo `#8438E4`, «Я» con sombrero y globo «да»), pantalla de arranque oscura, orientación vertical, barra de estado oscura, atrás del sistema ligado a la History API en `MainActivity.java`).
- El APK se firma con una llave de **depuración** fija guardada en el secreto `ANDROID_DEBUG_KEYSTORE` del repositorio (el .keystore en base64, contraseña `android`, alias `androiddebugkey`). Con ella cada APK nuevo se instala encima del anterior. Si el secreto no existe, Gradle crea una llave distinta en cada build y hay que desinstalar antes de actualizar.
- Google Play: si existen los secretos `PLAY_UPLOAD_KEYSTORE` (llave de subida en base64, alias `subida`) y `PLAY_KEYSTORE_PASSWORD`, el flujo también arma `ruso-de-bolsillo-beta.aab` firmado para subir a Play Console. Apunta a Android 16 (API 36).
- `versionCode` es el número de corrida del flujo y `versionName` la versión de la beta (en el flujo).
- Recordatorio diario (4.2.4): plugin propio `Recordatorio` (`RecordatorioPlugin.java`, `Recordatorio.java`, `RecordatorioReceiver.java`). La alarma la programa el aparato (no necesita servicios de Google); a la hora del aviso pregunta a Supabase con `practico_hoy_beta(clave, día)` si la cuenta ya practicó y solo avisa si no (sin internet, avisa igual). Ícono chico: `res/drawable/ic_stat_ruso.xml`.
- Probar en local (necesita JDK 21 y el SDK de Android): `cd android-app && npm ci && npx cap sync android && cd android && ./gradlew assembleDebug`.
