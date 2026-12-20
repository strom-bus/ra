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
- Las pestañas del panel (forma, giro, luz a, luz b, vida, sonido) cambian la imagen y el sonido a la vez. La pestaña sonido tiene un eq y efectos: metal, anillo, delay y reverb.
- "abrir en ventana" muestra solo la forma en una ventana aparte, para proyectarla.

Teclas: `cmd/ctrl + z` deshace, `espacio` pausa, `s` y `w` cambian las capas de la forma.

Está probado en Chrome, en computador. Conviene usar audífonos o parlantes.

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
