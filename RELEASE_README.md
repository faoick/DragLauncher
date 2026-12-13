# DragLauncher 1.0.1 для Windows x64

[Скачать переносимый EXE](https://github.com/faoick/DragLauncher/releases/download/v1.0.1/DragLauncher-1.0.1-Portable-x64.exe) · [Контрольная сумма](https://github.com/faoick/DragLauncher/releases/download/v1.0.1/SHA256SUMS.txt)

В этом выпуске исправлена ошибка, из-за которой сборки с модами запускались как Vanilla. Лаунчер устанавливает выбранный загрузчик и показывает его версию на карточке сборки.

## Что изменилось

- Поддерживаются профили Fabric, Forge, NeoForge и Quilt. Старые инстансы с выбранным загрузчиком можно запускать без пересоздания.
- Если для вашей сборки нет подходящего файла, Modrinth больше не скачивает случайную версию мода. После загрузки лаунчер проверяет SHA-512.
- Для каждой сборки доступен отдельный лог. В нём видны используемая Java и точное имя профиля.

## Как начать

Откройте EXE, выберите профиль, создайте инстанс и нажмите «Играть». При первом запуске нужен интернет. Обязательные зависимости модов установите отдельно через каталог Modrinth.

## Проверка файла

Сборка не подписана цифровым сертификатом. Чтобы сверить SHA-256, выполните в PowerShell в папке с файлом

```powershell
Get-FileHash .\DragLauncher-1.0.1-Portable-x64.exe -Algorithm SHA256
```

Ожидаемая сумма

```text
f47024cff6d49f62ca1970dcd927dfaafe4098991de819d072692798aafb7007
```

Выпуск форка [faoick/DragLauncher](https://github.com/faoick/DragLauncher) на основе [оригинального проекта Daigren](https://github.com/Daigren/DragLauncher).
