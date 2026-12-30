# Generador de arreglos de fingerstyle

Taller interactivo para armar arreglos sencillos de fingerstyle en guitarra.

## Usarlo

La página abre en **Acordes y rasgueo**: muestra los acordes y su pisada, y **Tocar canción** los hace sonar rasgueados. La vista **Arreglo fingerstyle** tiene el resto:

Abre `index.html` en el navegador. No hay que instalar nada.

1. Escribe los acordes (`C Lam G7 D/F#`, con `|` para separar compases y `[Coro]` para secciones) y pulsa **Armar con estos acordes**.
2. Elige la pisada de cada acorde y el patrón de mano derecha (o **Acercar las posiciones**).
3. Recorre el compás con ◀ ▶ para ver cómo se construye en el diapasón. Las casillas Bajo, Relleno y Melodía muestran cada capa por separado.
4. Toca el diapasón para añadir o quitar notas en el paso marcado, o usa **Sugerir**. También puedes escribir por notas la melodía que cantas (`mi - re do`) y usar el patrón **Solo bajo**.
5. Escucha, copia o descarga la tablatura y guarda el proyecto.

## Sacar los acordes de una canción

- **Con un enlace (YouTube u otro):** escribe además el nombre y el artista. Dentro de claude.ai, **Buscar acordes** los busca en la web. La página no lee el video.
- **Con un archivo de audio o video:** el programa estima los acordes (solo mayores y menores) sin subir el archivo a ningún sitio.

Revisa siempre el resultado antes de usarlo.

## Qué cuida el programa

- Detecta el tono (se puede fijar a mano) y marca cada acorde: diatónico, prestado o fuera.
- Con **No dejarme salir del tono**, no deja poner notas que no sean de la escala ni del acorde.
- Avisa cuando una nota queda lejos de la pisada.

## Pedir el arreglo a Claude

Publicada como artifact de claude.ai, la página tiene el botón **Armar arreglo**. Abierta en local, usa **Copiar petición para un chat** y pega la respuesta en **Pegar un arreglo**.

## Desarrollo

```bash
npm test
```

`js/theory.js` (acordes y tonos), `js/voicings.js` (pisadas), `js/arranger.js` (patrones, melodía, tab), `js/audio.js` (sonido), `js/listen.js` y `js/sources.js` (acordes desde una canción) y `js/app.js` (interfaz).
