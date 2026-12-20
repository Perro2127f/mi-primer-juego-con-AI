<!-- coderabbit-ai-generated:v1 -->

# Linde Nueve

Juego de tablero 1 contra 1: abre tu ruta con el peón y cambia la del rival con muros. La identidad visual, los sonidos, el tablero y las reglas del motor son una implementación original.

## Empezar

Requisitos: Node.js 22.12 o posterior y npm.

```sh
npm ci
npm run dev
npm test
npm run build
```

Abre la URL que muestra Vite. El duelo local y los tres niveles de práctica funcionan sin cuenta ni variables de entorno.

## Reglas y modos

- **Duelo local:** dos personas juegan en el mismo dispositivo. En cada turno se mueve un peón o se coloca un muro con longitud de dos celdas.
- **Práctica:** fácil usa pesos sobre jugadas legales; medio busca dos turnos con minimax; difícil busca tres turnos con poda alfa beta, distancias, reserva de muros, centro y paridad. La búsqueda se ejecuta en un Web Worker.
- **Online:** una sala privada tiene un código de cinco caracteres. El modo rankeado empareja a quienes eligen el mismo incremento y parte de 1200 ELO. Se aplica K=16 en las primeras veinte partidas rankeadas y K=32 después. El perfil guarda las veinte partidas online más recientes.
- **Clásico:** llega a la fila opuesta. Si hay un muro detrás del rival, el salto recto se sustituye por las diagonales libres; el borde por sí solo no habilita ese salto.
- **Blitz:** llega al centro (E5). Son tres minutos por lado y puede jugarse en local, práctica o sala privada. Las partidas rankeadas usan el modo clásico.
- **Reloj online:** cinco minutos por lado en clásico, con un incremento opcional de tres segundos por jugada. Perder por tiempo concede la victoria al rival; si al resolver el tiempo ambos relojes quedan a cero, se declara empate.

Para colocar un muro, elige **Colocar muro**, selecciona o arrastra sobre un espacio del tablero, rota si hace falta y confirma. Con teclado, usa Tab para llegar a los espacios de muro, las flechas para recorrerlos y Enter para preparar uno.

## Online en desarrollo

Para el emulador de Realtime Database instala Java 25. Usa dos perfiles del navegador para simular dos identidades anónimas distintas.

```sh
npm --prefix functions ci
npm run emulators
```

En otra terminal, activa el modo local de Firebase y abre la aplicación:

```sh
VITE_USE_FIREBASE_EMULATORS=true npm run dev
```

Los emuladores escuchan en localhost: autenticación en 9099, base de datos en 9000 y funciones en 5001. Para ejecutar la prueba de integración con emuladores nuevos, detén la instancia anterior y ejecuta `npm run test:online`. El proyecto `demo-linde` solo utiliza servicios locales.

## Despliegue

1. En [Firebase](https://firebase.google.com/docs/web/setup), registra una app web, crea una base de datos de Realtime Database y activa [el proveedor anónimo](https://firebase.google.com/docs/auth/web/anonymous-auth). La [publicación de Cloud Functions](https://firebase.google.com/docs/functions/manage-functions) requiere el plan Blaze.
2. Copia `.env.example` a `.env.local` y rellena los valores de la app web. Usa la URL exacta de Realtime Database indicada en Firebase. Deja `VITE_USE_FIREBASE_EMULATORS=false` para producción. Solo se necesitan variables públicas de configuración de la app; las credenciales de servidor no van en Vite.
3. Despliega las funciones y las reglas en tu proyecto. Usa Node.js 22 para el entorno de funciones.

   ```sh
   npm ci
   npm --prefix functions ci
   npx firebase login
   npx firebase deploy --only functions,database --project TU_PROJECT_ID
   ```

4. En [Vercel](https://vercel.com/docs/frameworks/frontend/vite), importa el repositorio, añade las mismas variables `VITE_FIREBASE_*` y despliega. El comando es `npm run build` y la salida es `dist/`.

La función `arena` verifica la pertenencia a la sala, el turno, la versión de la jugada y el reloj. La base de datos solo permite lecturas a los participantes y al propietario de su perfil. Cuando una partida se queda sin espectadores conectados, el vencimiento se consolida al volver a la partida o a la cola rankeada mediante su hora de inicio guardada. Las transacciones de cola y liquidación están pensadas para una arena pequeña: las partidas, las salas abandonadas y los comprobantes de ELO no se purgan automáticamente.

## Estructura

| Ruta | Responsabilidad |
| --- | --- |
| `src/engine/` | Reglas, saltos, reloj, BFS y aplicación de jugadas |
| `src/ai/` | Búsqueda y Web Worker |
| `src/ui/` | Tablero, salas, perfil, ajustes y resultado |
| `src/multiplayer/` | Cliente Firebase, tipos y ELO |
| `functions/src/` | Validación, sincronización y liquidación en servidor |
| `tests/`, `tools/online-smoke.mjs` | Pruebas unitarias y de integración |
