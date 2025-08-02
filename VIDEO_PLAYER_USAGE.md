# Video Player для Terminal Canvas

## Описание

`VideoPlayer` - это класс для проигрывания видео в терминале с использованием ASCII art и вашей реализации Canvas. Видео конвертируется в ASCII символы и отображается через Canvas API.

## Требования

- **FFmpeg** должен быть установлен в системе
- Node.js с поддержкой ES modules
- TypeScript

### Установка FFmpeg

**macOS:**

```bash
brew install ffmpeg
```

**Ubuntu/Debian:**

```bash
sudo apt update
sudo apt install ffmpeg
```

**Windows:**
Скачайте с https://ffmpeg.org/download.html

## Использование

### Базовое использование

```typescript
import { Canvas } from "./canvas.js";
import { VideoPlayer } from "./video-player.js";

const canvas = new Canvas();
const videoPlayer = new VideoPlayer(canvas);

// Загрузка видео
await videoPlayer.loadVideo("path/to/video.mp4");

// Воспроизведение
videoPlayer.play();

// В цикле рендеринга
function animate() {
  canvas.clear();
  videoPlayer.render();

  // Отображаем кадр
  terminal.partialWrite(canvas.frame());

  setTimeout(animate, 16); // ~60fps
}
```

### Демонстрация

Запустите готовое демо:

```bash
npm run video-demo
```

### Управление в демо

- `l` - загрузить видео файл
- `v` - переключить в видео режим
- `Space` - воспроизведение/пауза
- `←` `→` - предыдущий/следующий кадр
- `↑` `↓` - изменить FPS
- `r` - перезапустить видео
- `h` - переключить подсказки

## API VideoPlayer

### Конструктор

```typescript
new VideoPlayer(canvas: Canvas)
```

### Методы

#### `loadVideo(videoPath: string, targetWidth?: number, targetHeight?: number): Promise<void>`

Загружает видео файл и конвертирует в ASCII кадры.

- `videoPath` - путь к видео файлу
- `targetWidth` - целевая ширина (по умолчанию: canvas.width / 2)
- `targetHeight` - целевая высота (по умолчанию: canvas.height / 2)

#### `play(): void`

Начинает воспроизведение видео.

#### `pause(): void`

Ставит видео на паузу.

#### `stop(): void`

Останавливает видео и сбрасывает позицию.

#### `nextFrame(): void`

Переходит к следующему кадру.

#### `previousFrame(): void`

Переходит к предыдущему кадру.

#### `seekToFrame(frameNumber: number): void`

Переходит к указанному кадру.

#### `render(): void`

Рендерит текущий кадр на Canvas.

#### `cleanup(): void`

Очищает ресурсы и временные файлы.

### Свойства

#### `running: boolean` (readonly)

Показывает, воспроизводится ли видео.

#### `currentFrame: number` (readonly)

Номер текущего кадра.

#### `totalFrames: number` (readonly)

Общее количество кадров.

#### `fps: number`

Частота кадров для воспроизведения (1-60).

## Поддерживаемые форматы

VideoPlayer поддерживает все форматы, которые поддерживает FFmpeg:

- MP4, AVI, MOV, MKV
- WebM, FLV, 3GP
- И многие другие

## Принцип работы

1. **Загрузка видео**: FFmpeg извлекает кадры в градациях серого
2. **Конвертация в ASCII**: Каждый пиксель конвертируется в ASCII символ на основе яркости
3. **Рендеринг**: ASCII кадры отображаются через Canvas API
4. **Воспроизведение**: Кадры меняются с заданной частотой

### ASCII символы по яркости

```
" .:-=+*#%@"
```

От самых темных (пространство) до самых ярких (@).

### Цветовая схема

- `@`, `%` - белый
- `#`, `*` - cyan
- `+`, `=` - синий
- остальные - magenta

## Примеры интеграции

### Интеграция в существующий проект

```typescript
// В основном цикле анимации
if (isVideoMode) {
  videoPlayer.render();
} else {
  // Ваша обычная логика рендеринга
  drawSolarSystem();
}
```

### Обработка событий клавиатуры

```typescript
keyboard.on((key) => {
  switch (key) {
    case "space":
      if (videoPlayer.running) {
        videoPlayer.pause();
      } else {
        videoPlayer.play();
      }
      break;
    case "left":
      videoPlayer.previousFrame();
      break;
    case "right":
      videoPlayer.nextFrame();
      break;
  }
});
```

## Производительность

- Рекомендуемый размер видео: не более 80x40 символов
- Оптимальная частота кадров: 15-30 FPS
- Для больших видео используйте параметры `targetWidth` и `targetHeight`

## Ограничения

- Только черно-белое отображение (ASCII art)
- Производительность зависит от размера терминала
- Требует установленного FFmpeg
- Временные файлы создаются в папке `temp/`

## Устранение неполадок

### FFmpeg не найден

```
Error: spawn ffmpeg ENOENT
```

Установите FFmpeg и убедитесь, что он доступен в PATH.

### Видео не загружается

```
FFmpeg process exited with code 1
```

Проверьте формат видео и путь к файлу.

### Низкая производительность

- Уменьшите размер видео параметрами `targetWidth/targetHeight`
- Снизьте FPS
- Используйте короткие видео для тестирования
