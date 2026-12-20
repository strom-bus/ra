# RA

**pirámide · forma · sonido**

Dibuja sobre las caras de una pirámide que gira. Los trazos se vuelven una forma 3D, y todo lo que se ve suena.

**Pruébalo en el navegador: https://strom-bus.github.io/ra/**

RA fue creado como un ejercicio creativo rápido por Gabriel Castillo, Sebastian Quispe y Wilhelm Schütze en [Colmena](https://linktr.ee/_COLMENA), Lima, diciembre de 2026.

Gracias a Luis Sierra y Omar Córdova por sus comentarios y aportes en las pruebas finales.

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

### Mapa de controles

Cada control cambia la imagen y el sonido a la vez. Este cuadro dice qué hace cada uno en cada lado.

| Pestaña | Control | En la imagen | En el sonido |
| --- | --- | --- | --- |
| forma | estilo | La superficie: orgánico, cristal o coral | El carácter del fondo y el sonido de la muerte. Orgánico: cálido, se abre cuanto más forma hay. Cristal: resonancia metálica y un acorde afinado a la cara que dibujas; al morir, explosiones lejanas. Coral: crepitar, más denso cuantas más ramas; al morir, ramas que se quiebran |
| forma | detalle | Cuánto detalle tiene la forma | Al máximo, limpio. Al bajar entran un oscilador y un bitcrusher |
| forma | tono | El color de la forma | La nota base (escala pentatónica). Las cuatro caras se afinan a partir de ella |
| forma | saturación | Cuánto color tiene | La resonancia de las caras (de soplo a nota) y la distorsión |
| forma | opacidad | La transparencia | La reverb: cuanto más transparente, más reverb |
| forma | respiración | En orgánico, la superficie se mueve y se hincha con el volumen. Se puede apagar | No cambia el sonido: es la imagen la que sigue al sonido |
| giro | eje x | Velocidad de giro en X | Barrido del filtro |
| giro | eje y | Velocidad de giro en Y | Vaivén entre izquierda y derecha |
| giro | eje z | Velocidad de giro en Z | Vibrato |
| luz a / luz b | tono | El color de la luz | El timbre (un formante) |
| luz a / luz b | saturación | Cuánto color tiene la luz | Cuánto se marca ese timbre |
| luz a / luz b | intensidad | Cuánto ilumina | El nivel |
| luz a / luz b | horizontal | La posición alrededor de la pirámide | El paneo |
| luz a / luz b | vertical | La altura | El brillo |
| luz a / luz b | órbita | La velocidad con que gira | La velocidad del rotor: la luz A mueve los agudos y la B los graves |
| luz a / luz b | arco | La velocidad con que sube y baja | Mueve la altura, y con ella el brillo |
| vida | vida | Cuánto dura la forma antes de desprenderse | El largo de la reverb y la lentitud con que todo entra y se va |
| vida | final | Cómo se va: implosión, deriva o explosión | La forma de cada grano: crece hacia el centro, se aleja o sale de golpe |
| vida | trozos | El tamaño de los trozos que se desprenden | Trozos grandes: menos sonidos y más graves |
| vida | partículas | El tamaño de las partículas | Finas: agudas. Gruesas: graves y con más ruido |
| vida | desprende | La velocidad con que se suelta | Lento: sonidos que aparecen despacio. Rápido: chasquidos |
| vida | vuelo | Cuánto viaja el polvo | Cuánto dura cada grano y cuánto recorre entre izquierda y derecha |
| vida | remolino | Cuánto gira el polvo | Vibrato y giro del polvo entre izquierda y derecha |
| (abajo) | trazo | El grosor del pincel | Fino: sonido delgado. Grueso: con cuerpo |

Lo que haces al dibujar también suena:

| Al dibujar | En el sonido |
| --- | --- |
| La velocidad del trazo | Lento casi no suena; rápido, un rugido que sube de golpe. También sacude y acerca la forma |
| La cara donde dibujas | Cada cara tiene su nota y su voz |
| Acercarte a una arista | El filtro se abre y la voz se funde con la de la cara vecina |
| Un quiebre brusco del trazo | Un latigazo de ruido |
| Hacia dónde mira cada cara | Suena más la que mira hacia ti. La que queda arriba sube una octava y la de abajo baja una |
| El tamaño de la forma | Cuanto más grande, más retumbe grave |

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

## Licencia

Publicado bajo la [GNU Affero General Public License v3.0](LICENSE).

Copyright © 2026 Gabriel Castillo, Sebastian Quispe y Wilhelm Schütze.

Como en todo proyecto AGPL, si pones en línea una versión modificada tienes que ofrecer el código de esa versión a quienes la usen.
