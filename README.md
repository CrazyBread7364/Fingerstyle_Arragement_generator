# Generador de arreglos de fingerstyle

Taller interactivo para armar arreglos sencillos de fingerstyle en guitarra.

## Usarlo

Abre `index.html` en el navegador. No hay que instalar nada.

1. Escribe los acordes (`C Lam G7 D/F#`, con `|` para separar compases y `[Coro]` para secciones) y pulsa **Armar con estos acordes**.
2. Elige la pisada de cada acorde y el patrón de mano derecha (o **Acercar las posiciones**).
3. Recorre el compás con ◀ ▶ para ver cómo se construye en el diapasón. Las casillas Bajo, Relleno y Melodía muestran cada capa por separado.
4. Toca el diapasón para añadir o quitar notas en el paso marcado, o usa **Sugerir**.
5. Escucha, copia o descarga la tablatura y guarda el proyecto.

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

`js/theory.js` (acordes y tonos), `js/voicings.js` (pisadas), `js/arranger.js` (patrones, melodía, tab), `js/audio.js` (sonido) y `js/app.js` (interfaz).
