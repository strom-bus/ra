# RA

**pirámide · forma · sonido**

Dibuja sobre las caras de una pirámide que gira. Los trazos se vuelven una forma 3D, y todo lo que se ve suena.

**Pruébalo en el navegador: https://strom-bus.github.io/ra/**

RA fue creado como un ejercicio creativo rápido por Gabriel Castillo, Sebastian Quispe y Wilhelm Schütze en [Colmena](https://linktr.ee/_COLMENA), Lima, diciembre de 2026.

## Cómo se usa

- Arrastra sobre una cara de la pirámide para dibujar. Arrastra en el vacío para girarla.
- Elige el estilo de la forma: orgánico, cristal o coral. Cada uno tiene su propio sonido.
- El sonido sale de la geometría: sin forma hay silencio, cada cara tiene su nota y dibujar rápido suena más violento.
- La forma tiene un tiempo de vida. Al terminar se desprende en trozos y partículas, y eso también suena.
- Las pestañas del panel (forma, giro, luz a, luz b, vida, sonido) cambian la imagen y el sonido a la vez.
- "abrir en ventana" muestra solo la forma en una ventana aparte, para proyectarla.

Teclas: `cmd/ctrl + z` deshace, `espacio` pausa, `s` y `w` cambian las capas de la forma.

Está probado en Chrome, en computador. Conviene usar audífonos o parlantes.

### Las luces

Dos luces giran alrededor de la pirámide como satélites, cada una sobre su propio arco. Son la única iluminación: lo que no mira a ninguna queda en negro, y los reflejos de la forma también salen de ellas.

- Arrastra una luz para moverla por la esfera que rodea la pirámide. Mientras la sostienes, espera; al soltarla, sigue su camino desde ahí.
- En las pestañas "luz a" y "luz b" cada una tiene su color (tono y saturación), su intensidad y su posición (horizontal y vertical).
- "órbita" es la velocidad con que gira alrededor de la pirámide y "arco" la velocidad con que sube y baja pasando por los polos. Con las dos en 0, la luz se queda quieta.
- Las luces también suenan. Juntas son un altavoz giratorio (Leslie) de dos rotores: la luz A mueve los agudos y la luz B los graves. La velocidad de la órbita es la del rotor, la posición de la luz da el paneo y el brillo, su color cambia el timbre y su intensidad el nivel.

### Los efectos

La pestaña "sonido" tiene un ecualizador y cuatro efectos. Por ellos pasa todo: el fondo, el trazo y los sonidos de la muerte de la forma. Parten neutros (suena igual que sin ellos) y "restablecer" los devuelve a ese punto.

- **eq**: cinco bandas (graves, cuerpo, medios, presencia, aire) para dar forma al sonido completo.
- **metal**: un resonador que vuelve metálico el sonido. Está afinado a la nota de la cara que dibujas, así que cambia de nota al cambiar de cara. Controles: mezcla, resonancia, tono y octava.
- **anillo**: un modulador en anillo, afinado igual que el metal. Controles: mezcla, octava y onda (seno, cuadrada, sierra).
- **delay**: un eco que va y vuelve entre izquierda y derecha. Controles: mezcla, tiempo, repetición y tono. Con mucha repetición los ecos se acumulan y se saturan.
- **reverb**: una sala propia, aparte de la reverb de la forma. Controles: mezcla, tamaño y tono.

El metal y el anillo muestran la nota a la que están afinados.

## Correrlo en tu máquina

Necesitas [Node.js](https://nodejs.org) 22 o más nuevo.

```bash
npm install
npm run dev
```

Para compilar la versión estática:

```bash
npm run build
```

El resultado queda en `dist/`. Cada `push` a `main` lo compila y lo publica solo en GitHub Pages.

## Con qué está hecho

[Vite](https://vite.dev), [three.js](https://threejs.org) y Web Audio. El sonido se sintetiza en el navegador, casi todo a partir de ruido blanco; no hay muestras de audio.
