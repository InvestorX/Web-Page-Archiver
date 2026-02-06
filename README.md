<p align="center">
  <img src="icons/icon128.png" alt="Web Page Archiver Logo" width="128" height="128">
</p>

<h1 align="center">📦 Web Page Archiver</h1>

<p align="center">
  <strong>ウェブページをMarkdown/HTML形式でアーカイブし、画像を一括保存するChrome拡張機能</strong>
</p>

<p align="center">
  <a href="#features">Features</a> •
  <a href="#installation">Installation</a> •
  <a href="#usage">Usage</a> •
  <a href="#license">License</a>
</p>

---

## ✨ Features

- 🗂️ **2つの保存形式** - Markdown または HTML 形式でコンテンツを保存
- 🖼️ **画像の自動抽出** - ページ内の画像を自動検出し、ローカルに保存
- 📦 **ZIP形式で一括ダウンロード** - 本文と画像をまとめてZIPファイルで保存
- 🎯 **CSSセレクタ指定** - 保存したい範囲をセレクタで柔軟に指定可能
- 🌸 **美しいUI** - 桜ピンク × ネオンブルーのモダンなデザイン

## 📥 Installation

### 開発者モードでのインストール

1. このリポジトリをクローンまたはダウンロード
   ```bash
   git clone https://github.com/InvestorX/web-page-archiver.git
   ```

2. Chrome で `chrome://extensions/` を開く

3. 右上の **「デベロッパーモード」** を有効化

4. **「パッケージ化されていない拡張機能を読み込む」** をクリック

5. クローンしたフォルダを選択

## 🚀 Usage

1. アーカイブしたいウェブページを開く

2. 拡張機能アイコン 📦 をクリック

3. **保存形式を選択**
   - `Markdown` - 軽量なテキスト形式（Obsidianなどと相性◎）
   - `HTML` - オリジナルのレイアウトを保持

4. **対象セレクタを指定**（オプション）
   - デフォルト: `[class*='p-article__content']`
   - ページに合わせてカスタマイズ可能

5. **「アーカイブ」** ボタンをクリック

6. ZIPファイルが自動ダウンロードされます！

### 📂 出力ファイル構成

```
article_title.zip
├── article.md (または .html)
└── images/
    ├── image_001.jpg
    ├── image_002.png
    └── ...
```

## 🔧 Permissions

この拡張機能は以下の権限を使用します：

| 権限 | 用途 |
|------|------|
| `activeTab` | 現在のタブのコンテンツにアクセス |
| `downloads` | ZIPファイルのダウンロード |
| `scripting` | ページからコンテンツを抽出 |

## 📁 Project Structure

```
web-page-archiver/
├── manifest.json       # 拡張機能の設定
├── popup.html          # ポップアップUI
├── popup.css           # スタイル（桜ピンク × ネオンブルー）
├── popup.js            # UIロジック・ZIP生成
├── background.js       # バックグラウンド処理
├── lib/
│   └── jszip.min.js    # ZIP生成ライブラリ
└── icons/
    └── icon128.png     # 拡張機能アイコン
```

## 🍣 License

<p align="center">
  <img src="https://raw.githubusercontent.com/nicolerichter/sushiware/main/sushi%403x.png" alt="Sushiware" width="96">
</p>

**Sushiware License**

このソフトウェアは「Sushiware」ライセンスの下で公開されています。

> このソフトウェアを使用して気に入った場合は、いつか開発者 [@InvestorX](https://github.com/InvestorX) に寿司🍣を奢ってください。

```
"THE SUSHI-WARE LICENSE" (Revision 42):
InvestorX wrote this software. As long as you retain this notice,
you can do whatever you want with this stuff. If we meet someday,
and you think this stuff is worth it, you can buy me sushi in return.
```

---

<p align="center">
  Made with 💖 by <a href="https://github.com/InvestorX">InvestorX</a>
</p>
