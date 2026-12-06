# 开发协作规范

## 分支

`main` 是稳定主分支，不建长期 `develop` 分支。每项任务从最新的 `main` 新建一个分支，对应一个 PR。分支使用 `类型/英文短横线描述`，例如 `feat/product-import`。类型可用 `feat`、`fix`、`docs`、`refactor`、`test`、`chore`、`ci`、`hotfix`。紧急修复也走 PR，分支使用 `hotfix/`，提交及 PR 使用 `fix`。已有 issue 时，可把编号写入分支名，例如 `fix/42-csv-header`。

```sh
git switch main
git pull --ff-only
git switch -c feat/product-import
# 完成修改后
npm run check
npm test
git add -- <本次改动的文件>
git diff --cached
git commit -m "feat(picker): 支持导入商品 CSV"
git push -u origin HEAD
```

## 提交与合并

- 每次提交只做一件事，避免混入无关格式调整或临时文件。提交信息和 PR 标题都用 `type(scope): 简短说明`，其中 `scope` 可省略。用一句话说明具体改动，中文或英文均可。
- 常用类型包括 `feat`（功能）、`fix`（修复）、`docs`（文档）、`refactor`（重构）、`test`（测试）、`chore`（维护）、`ci`（持续集成）。例如 `fix(extension): 恢复主图读取`、`docs: 更新本地启动步骤`。
- PR 目标为 `main`，说明改动、验证结果和未验证项。合并前确认分支已跟上最新的 `main`，等待自动检查通过，解决讨论后使用 **Squash and merge**。以 PR 标题作为最终提交标题，合并后删除任务分支。
- 已合并的变更需要撤销时，从 `main` 新建任务分支并通过 PR 提交 revert，不改写主分支历史。

## 公开仓库的文件范围

- `dist/` 是当前项目直接运行的前端文件，不是可丢弃的构建产物。前端源码、演示图和 CSV 模板一起跟踪。
- 保留 `package-lock.json` 和不含凭证的 `.env.example`。不要提交实际环境变量、依赖目录、合同、内部交付资料或真实采集数据。新增本地业务资料可放进已忽略的 `local-data/`。
- 自动检查使用本地测试和样例，不连接已登录的百应账号。涉及真实平台交互的变化，在 PR 中单独注明手工验证结果。
