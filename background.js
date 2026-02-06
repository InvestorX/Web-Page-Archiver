/**
 * Web Page Archiver - Background Script (Service Worker)
 * ダウンロード処理を担当するバックグラウンドスクリプト
 */

// メッセージリスナーを設定
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'download') {
        handleDownload(message.data)
            .then(result => sendResponse(result))
            .catch(error => sendResponse({ success: false, error: error.message }));
        return true; // 非同期レスポンスを示す
    }

    if (message.action === 'processContent') {
        handleProcessContent(message.data)
            .then(result => sendResponse(result))
            .catch(error => sendResponse({ success: false, error: error.message }));
        return true;
    }

    if (message.action === 'fetchImage') {
        handleFetchImage(message.url)
            .then(result => sendResponse(result))
            .catch(error => sendResponse({ success: false, error: error.message }));
        return true;
    }
});

/**
 * コンテンツを処理してZIP用に準備
 * @param {Object} data - データ
 * @returns {Promise<Object>}
 */
async function handleProcessContent(data) {
    const { html, images, title, format, url } = data;

    const timestamp = formatTimestamp(new Date());
    const safeTitle = sanitizeForFilename(title);
    const folderName = `${timestamp}_${safeTitle}`;

    let content = html;

    if (format === 'markdown') {
        content = convertToMarkdown(html, url, images);
    } else {
        content = wrapHtml(html, title, url, images);
    }

    const ext = format === 'markdown' ? 'md' : 'html';

    return { success: true, content, folderName, ext };
}

/**
 * 画像をfetchしてBase64で返す
 * @param {string} url - 画像URL
 * @returns {Promise<Object>}
 */
async function handleFetchImage(url) {
    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const blob = await response.blob();
        const arrayBuffer = await blob.arrayBuffer();
        const base64 = btoa(
            new Uint8Array(arrayBuffer)
                .reduce((data, byte) => data + String.fromCharCode(byte), '')
        );

        return { success: true, data: base64, type: blob.type };
    } catch (error) {
        return { success: false, error: error.message };
    }
}


/**
 * ダウンロード処理を実行
 * @param {Object} data - ダウンロードデータ
 * @param {string} data.html - HTML/Markdownコンテンツ
 * @param {Array<{src: string, filename: string}>} data.images - 画像情報リスト
 * @param {string} data.title - 記事タイトル
 * @param {string} data.format - 出力形式 ('markdown' | 'html')
 * @param {string} data.url - 元のページURL
 * @returns {Promise<{success: boolean, downloadedCount: number}>}
 */
async function handleDownload(data) {
    const { html, images, title, format, url } = data;

    // フォルダ名を生成（ASCII文字のみ使用して安全に）
    const timestamp = formatTimestamp(new Date());
    const folderName = `archive_${timestamp}`;

    let downloadedCount = 0;

    // コンテンツを処理
    let content = html;

    // Markdown変換（必要な場合）
    if (format === 'markdown') {
        content = convertToMarkdown(html, url, images);
    } else {
        // HTML形式の場合はスタイル付きHTMLとして整形
        content = wrapHtml(html, title, url, images);
    }

    // 本文ファイルをダウンロード
    const ext = format === 'markdown' ? 'md' : 'html';
    const contentFilename = `${folderName}/article.${ext}`;

    // Base64エンコードしてダウンロード
    const base64Content = btoa(unescape(encodeURIComponent(content)));
    const mimeType = format === 'markdown' ? 'text/markdown' : 'text/html';
    const contentDataUrl = `data:${mimeType};base64,${base64Content}`;

    try {
        await downloadWithRetry(contentDataUrl, contentFilename);
        downloadedCount++;
    } catch (error) {
        console.error('本文のダウンロード失敗:', error);
        throw new Error('本文ファイルのダウンロードに失敗しました');
    }

    // 画像をダウンロード
    for (const image of images) {
        try {
            const imageFilename = `${folderName}/images/${image.filename}`;
            await downloadWithRetry(image.src, imageFilename);
            downloadedCount++;
        } catch (error) {
            console.error(`画像のダウンロード失敗 (${image.filename}):`, error);
            // 画像の失敗は続行
        }
    }

    return { success: true, downloadedCount };
}

/**
 * ダウンロードをPromiseでラップ（完了を待つ）
 * @param {string} url - ダウンロードURL
 * @param {string} filename - 保存ファイル名
 * @returns {Promise<void>}
 */
function downloadWithRetry(url, filename) {
    return new Promise((resolve, reject) => {
        chrome.downloads.download({
            url: url,
            filename: filename,
            saveAs: false,
            conflictAction: 'uniquify'
        }, (downloadId) => {
            if (chrome.runtime.lastError) {
                reject(new Error(chrome.runtime.lastError.message));
            } else if (downloadId === undefined) {
                reject(new Error('ダウンロードIDが取得できませんでした'));
            } else {
                resolve();
            }
        });
    });
}

/**
 * ファイル名として安全な文字列に変換（日本語OK）
 * @param {string} name - 元の名前
 * @returns {string} 安全なファイル名
 */
function sanitizeForFilename(name) {
    return name
        .replace(/[\\/:*?"<>|]/g, '')  // Windowsで使えない文字を除去
        .replace(/[\r\n\t]/g, '')      // 改行・タブを除去
        .replace(/\s+/g, '_')          // 空白をアンダースコアに
        .trim()
        .substring(0, 80) || 'untitled';
}

/**
 * HTMLをMarkdown形式に変換
 * @param {string} html - 変換元HTML
 * @param {string} sourceUrl - 元のページURL
 * @param {Array<{src: string, filename: string}>} images - 画像リスト
 * @returns {string} Markdown形式のテキスト
 */
function convertToMarkdown(html, sourceUrl, images) {
    // 簡易的なHTML→Markdown変換
    let md = html;

    // ブロック要素の変換
    md = md.replace(/<h1[^>]*>(.*?)<\/h1>/gi, '\n# $1\n');
    md = md.replace(/<h2[^>]*>(.*?)<\/h2>/gi, '\n## $1\n');
    md = md.replace(/<h3[^>]*>(.*?)<\/h3>/gi, '\n### $1\n');
    md = md.replace(/<h4[^>]*>(.*?)<\/h4>/gi, '\n#### $1\n');
    md = md.replace(/<h5[^>]*>(.*?)<\/h5>/gi, '\n##### $1\n');
    md = md.replace(/<h6[^>]*>(.*?)<\/h6>/gi, '\n###### $1\n');

    // リストの変換
    md = md.replace(/<li[^>]*>(.*?)<\/li>/gi, '- $1\n');
    md = md.replace(/<\/?[ou]l[^>]*>/gi, '\n');

    // 段落と改行
    md = md.replace(/<p[^>]*>(.*?)<\/p>/gi, '\n$1\n');
    md = md.replace(/<br\s*\/?>/gi, '\n');
    md = md.replace(/<hr\s*\/?>/gi, '\n---\n');

    // インライン要素
    md = md.replace(/<strong[^>]*>(.*?)<\/strong>/gi, '**$1**');
    md = md.replace(/<b[^>]*>(.*?)<\/b>/gi, '**$1**');
    md = md.replace(/<em[^>]*>(.*?)<\/em>/gi, '*$1*');
    md = md.replace(/<i[^>]*>(.*?)<\/i>/gi, '*$1*');
    md = md.replace(/<code[^>]*>(.*?)<\/code>/gi, '`$1`');

    // リンク
    md = md.replace(/<a[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gi, '[$2]($1)');

    // コードブロック
    md = md.replace(/<pre[^>]*><code[^>]*>([\s\S]*?)<\/code><\/pre>/gi, '\n```\n$1\n```\n');
    md = md.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, '\n```\n$1\n```\n');

    // 引用
    md = md.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (match, content) => {
        return '\n' + content.split('\n').map(line => `> ${line.trim()}`).join('\n') + '\n';
    });

    // 残りのHTMLタグを除去
    md = md.replace(/<[^>]+>/g, '');

    // HTMLエンティティをデコード
    md = decodeHtmlEntities(md);

    // 連続する空行を整理
    md = md.replace(/\n{3,}/g, '\n\n');
    md = md.trim();

    // ヘッダー情報を追加
    let header = `---
source: ${sourceUrl}
archived: ${new Date().toISOString()}
---

`;

    return header + md;
}

/**
 * HTMLをスタイル付きHTMLとしてラップ
 * @param {string} html - 記事のHTML
 * @param {string} title - タイトル
 * @param {string} sourceUrl - 元URL
 * @param {Array<{src: string, filename: string}>} images - 画像リスト
 * @returns {string} 完全なHTMLドキュメント
 */
function wrapHtml(html, title, sourceUrl, images) {
    return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <meta name="source" content="${escapeHtml(sourceUrl)}">
  <meta name="archived" content="${new Date().toISOString()}">
  <style>
    body {
      max-width: 800px;
      margin: 0 auto;
      padding: 20px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Hiragino Sans", "Yu Gothic", sans-serif;
      line-height: 1.8;
      color: #333;
      background: #fff;
    }
    img { max-width: 100%; height: auto; display: block; margin: 1em 0; }
    
    /* コードブロック（複数行） */
    pre {
      background: #1e1e1e;
      color: #d4d4d4;
      padding: 1em;
      overflow-x: auto;
      border-radius: 6px;
      margin: 1em 0;
      font-family: "Consolas", "Monaco", "Courier New", monospace;
      font-size: 0.9em;
      line-height: 1.5;
      white-space: pre-wrap;
      word-wrap: break-word;
    }
    pre code {
      background: transparent;
      padding: 0;
      color: inherit;
      font-size: inherit;
    }
    
    /* インラインコード */
    code {
      background: #f1f1f1;
      padding: 0.2em 0.4em;
      border-radius: 3px;
      font-family: "Consolas", "Monaco", "Courier New", monospace;
      font-size: 0.9em;
      color: #e83e8c;
    }
    
    blockquote { 
      border-left: 4px solid #ddd; 
      margin: 1em 0; 
      padding-left: 1em; 
      color: #666;
      background: #f9f9f9;
      padding: 0.5em 1em;
      border-radius: 0 4px 4px 0;
    }
    a { color: #0066cc; }
    h1, h2, h3 { margin-top: 1.5em; }
    .archive-info { 
      background: #f8f9fa; 
      padding: 1em; 
      margin-bottom: 2em; 
      border-radius: 4px; 
      font-size: 0.9em;
      border: 1px solid #e9ecef;
    }
    article { line-height: 1.8; }
    
    /* note.com特有のコードブロッククラス対応 */
    [class*="code"], [class*="Code"], [class*="pre"], [class*="Pre"] {
      font-family: "Consolas", "Monaco", "Courier New", monospace !important;
    }
    
    /* コードブロックコンテナ */
    .code-block-wrapper {
      position: relative;
      margin: 1em 0;
    }
    .code-block-wrapper pre {
      margin: 0;
    }
    
    /* コピーボタン */
    .copy-btn {
      position: absolute;
      top: 8px;
      right: 8px;
      background: #4a4a4a;
      color: #fff;
      border: none;
      padding: 6px 12px;
      border-radius: 4px;
      cursor: pointer;
      font-size: 12px;
      opacity: 0.7;
      transition: opacity 0.2s, background 0.2s;
    }
    .copy-btn:hover {
      opacity: 1;
      background: #666;
    }
    .copy-btn.copied {
      background: #28a745;
      opacity: 1;
    }
  </style>
</head>
<body>
  <div class="archive-info">
    <strong>アーカイブ元:</strong> <a href="${escapeHtml(sourceUrl)}" target="_blank">${escapeHtml(sourceUrl)}</a><br>
    <strong>保存日時:</strong> ${new Date().toLocaleString('ja-JP')}<br>
    <strong>画像数:</strong> ${images.length}枚（imagesフォルダに保存）
  </div>
  <article>
    ${html}
  </article>
  
  <script>
    // コードブロックにコピーボタンを追加
    document.querySelectorAll('pre').forEach(function(pre) {
      // ラッパーで囲む
      var wrapper = document.createElement('div');
      wrapper.className = 'code-block-wrapper';
      pre.parentNode.insertBefore(wrapper, pre);
      wrapper.appendChild(pre);
      
      // コピーボタンを追加
      var btn = document.createElement('button');
      btn.className = 'copy-btn';
      btn.textContent = 'コピー';
      btn.onclick = function() {
        var code = pre.textContent;
        navigator.clipboard.writeText(code).then(function() {
          btn.textContent = 'コピー完了！';
          btn.classList.add('copied');
          setTimeout(function() {
            btn.textContent = 'コピー';
            btn.classList.remove('copied');
          }, 2000);
        }).catch(function() {
          // フォールバック
          var textarea = document.createElement('textarea');
          textarea.value = code;
          document.body.appendChild(textarea);
          textarea.select();
          document.execCommand('copy');
          document.body.removeChild(textarea);
          btn.textContent = 'コピー完了！';
          btn.classList.add('copied');
          setTimeout(function() {
            btn.textContent = 'コピー';
            btn.classList.remove('copied');
          }, 2000);
        });
      };
      wrapper.appendChild(btn);
    });
  </script>
</body>
</html>`;
}

/**
 * タイムスタンプを文字列にフォーマット
 * @param {Date} date - 日時
 * @returns {string} YYYYMMDD_HHMMSS形式の文字列
 */
function formatTimestamp(date) {
    const pad = n => String(n).padStart(2, '0');
    return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

/**
 * HTMLエンティティをデコード
 * @param {string} text - エンコードされたテキスト
 * @returns {string} デコードされたテキスト
 */
function decodeHtmlEntities(text) {
    const entities = {
        '&amp;': '&',
        '&lt;': '<',
        '&gt;': '>',
        '&quot;': '"',
        '&#39;': "'",
        '&nbsp;': ' '
    };
    return text.replace(/&[#\w]+;/g, match => entities[match] || match);
}

/**
 * HTMLをエスケープ
 * @param {string} text - エスケープするテキスト
 * @returns {string} エスケープされたテキスト
 */
function escapeHtml(text) {
    const escapes = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    };
    return String(text).replace(/[&<>"']/g, char => escapes[char]);
}
