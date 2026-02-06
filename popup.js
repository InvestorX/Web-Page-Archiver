/**
 * Web Page Archiver - Popup Script
 * ポップアップUIのロジックを管理するスクリプト
 */

document.addEventListener('DOMContentLoaded', init);

/**
 * 初期化処理
 * @returns {void}
 */
function init() {
  loadCurrentTab();
  setupFormatButtons();
  setupArchiveButton();
}

/**
 * 現在のタブ情報を読み込んでUIに表示
 * @returns {Promise<void>}
 */
async function loadCurrentTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      document.getElementById('pageTitle').textContent = tab.title || 'タイトル不明';
      document.getElementById('pageUrl').textContent = tab.url || '';
    }
  } catch (error) {
    console.error('タブ情報の取得に失敗:', error);
    document.getElementById('pageTitle').textContent = 'エラー';
  }
}

/**
 * フォーマット選択ボタンのイベント設定
 * @returns {void}
 */
function setupFormatButtons() {
  const buttons = document.querySelectorAll('.format-btn');
  buttons.forEach(btn => {
    btn.addEventListener('click', () => {
      buttons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });
}

/**
 * アーカイブボタンのイベント設定
 * @returns {void}
 */
function setupArchiveButton() {
  const archiveBtn = document.getElementById('archiveBtn');
  archiveBtn.addEventListener('click', handleArchive);
}

/**
 * アーカイブ処理を実行（ZIPでダウンロード）
 * @returns {Promise<void>}
 */
async function handleArchive() {
  const archiveBtn = document.getElementById('archiveBtn');

  try {
    // UI更新: ローディング状態
    archiveBtn.disabled = true;
    showStatus('loading', 'コンテンツを抽出中...');

    // 設定を取得
    const format = document.querySelector('.format-btn.active').dataset.format;
    const selector = document.getElementById('selectorInput').value.trim();

    if (!selector) {
      throw new Error('セレクタを入力してください');
    }

    // 現在のタブを取得
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
      throw new Error('タブが見つかりません');
    }

    // コンテンツスクリプトを注入して実行
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractContent,
      args: [selector, format]
    });

    if (!results?.[0]?.result) {
      throw new Error('コンテンツの抽出に失敗しました');
    }

    const { html, images, title, error } = results[0].result;

    if (error) {
      throw new Error(error);
    }

    showStatus('loading', 'ZIPファイルを作成中...');

    // バックグラウンドに処理済みコンテンツを取得
    const response = await chrome.runtime.sendMessage({
      action: 'processContent',
      data: { html, images, title, format, url: tab.url }
    });

    if (!response?.success) {
      throw new Error(response?.error || 'コンテンツ処理に失敗');
    }

    const { content, folderName, ext } = response;

    // ZIPファイルを作成
    const zip = new JSZip();

    // 本文ファイルを追加
    zip.file(`article.${ext}`, content);

    // 画像をダウンロードしてZIPに追加
    if (images.length > 0) {
      showStatus('loading', `画像をダウンロード中 (0/${images.length})...`);

      const imagesFolder = zip.folder('images');
      let downloadedCount = 0;

      for (const image of images) {
        try {
          const imageData = await fetchImageAsBlob(image.src);
          if (imageData) {
            imagesFolder.file(image.filename, imageData);
            downloadedCount++;
            showStatus('loading', `画像をダウンロード中 (${downloadedCount}/${images.length})...`);
          }
        } catch (err) {
          console.warn(`画像のダウンロードをスキップ: ${image.filename}`, err);
        }
      }
    }

    showStatus('loading', 'ZIPを生成中...');

    // ZIPを生成してダウンロード
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    const zipUrl = URL.createObjectURL(zipBlob);

    // ダウンロード実行
    await chrome.downloads.download({
      url: zipUrl,
      filename: `${folderName}.zip`,
      saveAs: false
    });

    // URLを解放
    setTimeout(() => URL.revokeObjectURL(zipUrl), 1000);

    const totalFiles = 1 + images.length;
    showStatus('success', `✓ ${totalFiles}個のファイルをZIPで保存しました`);

  } catch (error) {
    console.error('Archive error:', error);
    showStatus('error', `エラー: ${error.message}`);
  } finally {
    archiveBtn.disabled = false;
  }
}

/**
 * 画像をBlobとしてダウンロード
 * @param {string} url - 画像URL
 * @returns {Promise<Blob|null>}
 */
async function fetchImageAsBlob(url) {
  try {
    const response = await fetch(url, {
      mode: 'cors',
      credentials: 'omit'
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    return await response.blob();
  } catch (error) {
    // CORSエラーの場合はバックグラウンドで取得を試みる
    try {
      const result = await chrome.runtime.sendMessage({
        action: 'fetchImage',
        url: url
      });

      if (result?.data) {
        // Base64からBlobに変換
        const byteString = atob(result.data);
        const ab = new ArrayBuffer(byteString.length);
        const ia = new Uint8Array(ab);
        for (let i = 0; i < byteString.length; i++) {
          ia[i] = byteString.charCodeAt(i);
        }
        return new Blob([ab], { type: result.type || 'image/jpeg' });
      }
    } catch (bgError) {
      console.warn('バックグラウンドでの画像取得も失敗:', bgError);
    }

    return null;
  }
}

/**
 * ステータス表示を更新
 * @param {'success' | 'error' | 'loading'} type - ステータスタイプ
 * @param {string} message - 表示メッセージ
 * @returns {void}
 */
function showStatus(type, message) {
  const status = document.getElementById('status');
  status.className = `status show ${type}`;
  status.textContent = message;
}

/**
 * ページ内でコンテンツを抽出する関数（コンテンツスクリプトとして実行）
 * @param {string} selector - 抽出対象のCSSセレクタ
 * @param {string} format - 出力形式 ('markdown' | 'html')
 * @returns {{html: string, images: Array<{src: string, filename: string}>, title: string, error?: string}}
 */
function extractContent(selector, format) {
  /**
   * 画像URLから拡張子を取得
   * @param {string} url - 画像URL
   * @returns {string} 拡張子（ドット付き）
   */
  function getImageExtension(url) {
    try {
      const pathname = new URL(url).pathname;
      const match = pathname.match(/\.(jpe?g|png|gif|webp|svg|bmp)(\?|$)/i);
      return match ? `.${match[1].toLowerCase()}` : '.jpg';
    } catch {
      return '.jpg';
    }
  }

  /**
   * ファイル名として使用できない文字を除去
   * @param {string} name - 元のファイル名
   * @returns {string} サニタイズされたファイル名
   */
  function sanitizeFilename(name) {
    return name
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, '_')
      .substring(0, 100);
  }

  try {
    // 対象要素を取得
    const element = document.querySelector(selector);
    if (!element) {
      return { error: `セレクタ "${selector}" に一致する要素が見つかりません` };
    }

    // 要素をクローン（元のDOMを変更しないため）
    const clone = element.cloneNode(true);

    // 画像情報を抽出
    const images = [];
    const imgElements = clone.querySelectorAll('img');

    imgElements.forEach((img, index) => {
      const src = img.src || img.dataset.src || img.getAttribute('data-original');
      if (src && !src.startsWith('data:')) {
        // ファイル名を生成
        const ext = getImageExtension(src);
        const filename = `image_${String(index + 1).padStart(3, '0')}${ext}`;
        images.push({ src, filename });

        // HTML形式: imgタグのsrcをローカルパスに変更
        // Markdown形式: 後で変換するのでプレースホルダーを設定
        img.setAttribute('src', `images/${filename}`);
        img.setAttribute('alt', img.alt || filename);
        img.removeAttribute('srcset');
        img.removeAttribute('data-src');
        img.removeAttribute('data-original');
        img.removeAttribute('loading');
        // スタイル属性は保持（サイズなど）
      }
    });

    // HTMLを取得
    let html = clone.innerHTML;

    // Markdown形式の場合は画像タグをMarkdown記法に変換
    if (format === 'markdown') {
      // imgタグを探して、src属性を抽出してMarkdown形式に変換
      html = html.replace(/<img[^>]+>/gi, (match) => {
        // src属性を抽出
        const srcMatch = match.match(/src=["']([^"']+)["']/i);
        const altMatch = match.match(/alt=["']([^"']*)["']/i);

        if (srcMatch) {
          const src = srcMatch[1];
          const alt = altMatch ? altMatch[1] : '';
          return `![${alt}](${src})`;
        }
        return match; // srcがなければそのまま
      });
    }

    // タイトルを取得
    const title = sanitizeFilename(document.title || 'untitled');

    return { html, images, title };
  } catch (error) {
    return { error: error.message };
  }
}
