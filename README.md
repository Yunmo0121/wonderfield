# Wonderfield

[Read online / 在线阅读](https://yunmo0121.github.io/wonderfield/) · [English](#english) · [中文](#中文)

![Turning up the coupling makes simulated fireflies flash in sync](docs/media/listening-dial.gif)

## English

Wonderfield is an interactive maths magazine. Each issue starts with something you can try, then works through the model behind it.

**Issue 1 — Synchrony** asks how fireflies come to flash together. Change coupling strength, interaction radius or noise in a local Kuramoto model and watch the group fall into or out of step. The issue also covers phase locking, the order parameter and a model in which fireflies communicate in pulses.

The simulations use seeded randomness, so you can replay the same experiment and compare measured synchrony with theory. *Flocks* is in preparation and *Life* is planned.

## 中文

Wonderfield 是一本可以动手玩的数学杂志。每期先从一个可以亲手试的实验开始，再讲背后的模型。

**第一期《同步》**从萤火虫为什么会同时闪光讲起。你可以在局部 Kuramoto 模型里调节耦合强度、相互作用半径或噪声，观察同步何时出现、何时消失。文章也介绍相位锁定、序参量，以及萤火虫通过脉冲相互影响的模型。

模拟使用固定种子的随机数，可以重复同一组实验，将测得的同步程度与理论比较。下一期 *Flocks* 正在准备，*Life* 已列入计划。

## Run locally / 本地运行

Install dependencies with Node.js and npm, then run the Vite development server.

用 Node.js 和 npm 安装依赖，再启动 Vite 开发服务器。

```sh
npm install
npm run dev
npm test
npm run experiments
npm run map
npm run build
```

`experiments` reruns the measurements, `map` regenerates the synchrony map, and `build` writes the static site to `dist/`.

`experiments` 重跑实验，`map` 重新生成同步相图，`build` 将静态站点构建到 `dist/`。

[Model and references / 模型与参考资料](docs/firefly-model.md) · [Design notes / 设计笔记](docs/design-notes.md) · [Roadmap / 后续选题](docs/roadmap.md)
