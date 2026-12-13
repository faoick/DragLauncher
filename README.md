<p align="center">
  <img src="docs/cover.svg" width="100%" alt="DragLauncher — лаунчер Minecraft Java Edition для Windows">
</p>

<p align="center">
  <a href="https://github.com/faoick/DragLauncher/releases/download/v1.0.1/DragLauncher-1.0.1-Portable-x64.exe"><img src="docs/download.svg" width="310" alt="Скачать DragLauncher 1.0.1 для Windows x64"></a>
</p>

<p align="center">
  <strong>1.0.1</strong> &nbsp;·&nbsp; Без установки &nbsp;·&nbsp; 82,3 МБ &nbsp;·&nbsp;
  <a href="https://github.com/faoick/DragLauncher/releases/tag/v1.0.1">Что нового</a> &nbsp;·&nbsp;
  <a href="RELEASE_README.md">SHA-256</a>
</p>

**DragLauncher** хранит каждую сборку Minecraft в отдельной папке. Можно играть с друзьями на Forge, тестировать моды на Fabric и держать рядом чистую Vanilla. У каждой сборки свои миры, настройки и моды.

![Библиотека DragLauncher с шестью примерами сборок](docs/library.png)

## Первый запуск

1. **Выберите профиль** в верхней части окна. Для локальной игры можно создать профиль Offline.
2. **Нажмите «Новый инстанс».** Выберите Minecraft и загрузчик. Лаунчер предложит совместимую версию. Для игры без модов выберите Vanilla.
3. **Добавьте моды.** Откройте «Моды, шейдеры, паки» → «Каталог Modrinth». Установите нужные моды и их обязательные зависимости. Свои JAR-файлы можно добавить через «Открыть папку».
4. **Нажмите «Играть».** При первом запуске нужен интернет. Лаунчер скачает базовый клиент и установит выбранный загрузчик. Подготовка Forge и NeoForge может занять несколько минут.

| Выбор версии загрузчика | Каталог Modrinth |
| :---: | :---: |
| [![Создание инстанса с Forge](docs/create.png)](docs/create.png) | [![Моды для Fabric в каталоге Modrinth](docs/catalog.png)](docs/catalog.png) |

## Что изменилось в 1.0.1

- **Fabric, Forge, NeoForge и Quilt** запускаются со своим профилем. Если загрузчик установить не удалось, лаунчер покажет ошибку и остановит запуск.
- **Modrinth** проверяет версию Minecraft, загрузчик и контрольную сумму скачанного файла.
- **Лог консоли** показывает события выбранной сборки. В первой части лога видны версия Java, профиль и класс запуска.

> [!TIP]
> Уже есть сборка из предыдущей версии? Запустите её как обычно. Если в настройках остался только тип загрузчика, лаунчер подберёт и сохранит номер версии. Миры и моды останутся в папке сборки.

## Помощь

<details>
<summary><strong>Какую Java выбрать?</strong></summary>

Оставьте автоматический выбор в настройках. Лаунчер сверит требования игры с установленными версиями Java. Путь к `java.exe` можно указать вручную.

| Пример версии Minecraft | Версия Java |
| --- | --- |
| 1.16.5 | 8 |
| 1.20.1 | 17 |
| 1.21.1 | 21 |
| 26.4 | 25 |

Загрузить Java можно на сайте [Eclipse Adoptium](https://adoptium.net/temurin/releases/).

</details>

<details>
<summary><strong>Почему игра не видит мод?</strong></summary>

Сверьте версию игры и название загрузчика на карточке сборки с требованиями мода. Проверьте, включён ли мод во вкладке «Установленные». Если у файла есть обязательные зависимости, установите их отдельно. После изменений перезапустите игру.

| Содержимое | Папка внутри инстанса |
| --- | --- |
| Моды | `.minecraft/mods` |
| Ресурс-паки | `.minecraft/resourcepacks` |
| Шейдеры | `.minecraft/shaderpacks` |
| Миры | `.minecraft/saves` |

</details>

<details>
<summary><strong>Как собрать лаунчер из исходников?</strong></summary>

Для сборки под Windows используйте Node.js 22.x от 22.16 и npm. Для запуска Minecraft также понадобится Java.

```powershell
git clone https://github.com/faoick/DragLauncher.git
cd DragLauncher
npm ci
npm test
npm run build
npm start
```

Команда `npm run dist:portable` собирает переносимый EXE. Команда `npm run dist` дополнительно создаёт установщик. Готовые файлы появятся в `release/`.

</details>

---

Форк [Daigren/DragLauncher](https://github.com/Daigren/DragLauncher) от [faoick](https://github.com/faoick). Исходный проект создал [Daigren](https://github.com/Daigren). Код распространяется по [GPL-3.0](LICENSE).

DragLauncher — независимый проект. Он не связан с Mojang Studios или Microsoft. Игровые файлы Minecraft в дистрибутив не входят.
