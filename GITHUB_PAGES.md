# GitHub Pages deploy

このプロジェクトはビルド不要の静的サイトです。GitHub Pages には `jinro-app` フォルダをそのまま配信します。

想定URL: `https://mmm-iii.github.io/jinro-sim/`

## 手順

1. GitHub に新しいリポジトリを作る。
2. このフォルダをリポジトリへ push する。
3. GitHub の `Settings` -> `Pages` で `Build and deployment` を `GitHub Actions` にする。
4. `Actions` タブで `Deploy GitHub Pages` が成功するのを待つ。
5. 表示された Pages URL を開く。

## 注意

- Gemini API キーは各ユーザーがブラウザで入力します。コードにはAPIキーを入れないでください。
- GitHub Pages で普通に公開すると、URLを知っている人は誰でもアプリを開けます。
- アプリのゲーム状態とAPIキーは各ユーザーのブラウザに保存されます。サーバーには保存されません。
