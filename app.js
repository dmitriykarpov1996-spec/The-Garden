(() => {
  const pageText = document.getElementById("pageText");
  const pageNumber = document.getElementById("pageNumber");
  const progressLabel = document.getElementById("progressLabel");
  const pageSlider = document.getElementById("pageSlider");
  const pageChapter = document.getElementById("pageChapter");
  const pageShell = document.getElementById("pageShell");
  const topbar = document.getElementById("topbar");
  const readerDock = document.getElementById("readerDock");
  const readerToast = document.getElementById("readerToast");

  const chaptersToggle = document.getElementById("chaptersToggle");
  const chaptersMenu = document.getElementById("chaptersMenu");
  const chaptersList = document.getElementById("chaptersList");

  const settingsToggle = document.getElementById("settingsToggle");
  const settingsPanel = document.getElementById("settingsPanel");

  const bookmarkTop = document.getElementById("bookmarkTop");
  const bookmarkBottom = document.getElementById("bookmarkBottom");
  const goBookmarkBtn = document.getElementById("goBookmark");
  const goBookmarkLabel = document.getElementById("goBookmarkLabel");

  const prevBtn = document.getElementById("prevPage");
  const nextBtn = document.getElementById("nextPage");

  const FONT_KEY = "garden-font-size-v2";
  const LINE_KEY = "garden-line-height-v2";
  const PAGE_KEY = "garden-reading-page";
  const OFFSET_KEY = "garden-reading-offset";
  const BOOKMARK_KEY = "garden-bookmark-offset";

  let rawBookText = "";
  let pages = [];
  let chapters = [];
  let currentPage = 0;
  let currentTextHeight = 480;

  let fontSize = Number(localStorage.getItem(FONT_KEY)) || 17;
  let lineHeight = Number(localStorage.getItem(LINE_KEY)) || 1.42;

  const savedBookmarkOffset = localStorage.getItem(BOOKMARK_KEY);
  let bookmarkOffset =
    savedBookmarkOffset !== null && !Number.isNaN(Number(savedBookmarkOffset))
      ? Number(savedBookmarkOffset)
      : null;

  let toastTimer = null;
  let pageRenderTimer = null;
  let resizeTimer = null;

  function showToast(message) {
    readerToast.textContent = message;
    readerToast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      readerToast.classList.remove("is-visible");
    }, 2200);
  }

  function escapeHtml(text) {
    const el = document.createElement("div");
    el.textContent = text;
    return el.innerHTML;
  }

  function formatShortChapter(chapterTitle) {
    const match = chapterTitle.match(/^(Глава\s+\d+)/i);
    return match ? match[1] : chapterTitle;
  }

  function applyTypography() {
    document.documentElement.style.setProperty("--page-font-size", `${fontSize}px`);
    document.documentElement.style.setProperty("--page-line-height", lineHeight.toFixed(2));
    document.getElementById("fontValue").textContent = `${fontSize} px`;
    document.getElementById("lineValue").textContent = lineHeight.toFixed(2);
  }

  /* Рассчитывает высоту текстового блока так, чтобы вся страница целиком помещалась в экран */
  function computePageTextHeight() {
    const parchmentWrap = document.querySelector(".parchment-wrap");
    const chapterBanner = document.querySelector(".chapter-banner");
    const pageFooter = document.querySelector(".page-footer");

    const topReserve = window.innerWidth <= 560 ? 64 : 70;
    const bottomReserve = window.innerWidth <= 900 ? 124 : 100;
    const maxCardHeight = Math.min(820, window.innerHeight - topReserve - bottomReserve);

    const wrapStyle = window.getComputedStyle(parchmentWrap);
    const bannerStyle = window.getComputedStyle(chapterBanner);
    const footerStyle = window.getComputedStyle(pageFooter);

    const chromeHeight =
      parseFloat(wrapStyle.paddingTop) +
      parseFloat(wrapStyle.paddingBottom) +
      chapterBanner.offsetHeight +
      parseFloat(bannerStyle.marginBottom) +
      pageFooter.offsetHeight +
      parseFloat(footerStyle.marginTop);

    currentTextHeight = Math.max(240, Math.floor(maxCardHeight - chromeHeight));
    document.documentElement.style.setProperty(
      "--page-text-height",
      `${currentTextHeight}px`
    );
    return currentTextHeight;
  }

  function findPageByOffset(offset) {
    if (!pages.length || offset === null || Number.isNaN(offset)) return 0;
    let best = 0;
    for (let i = 0; i < pages.length; i++) {
      if (pages[i].startOffset <= offset) {
        best = i;
      } else {
        break;
      }
    }
    return best;
  }

  function getBookmarkPageIndex() {
    if (bookmarkOffset === null || !pages.length) return null;
    return findPageByOffset(bookmarkOffset);
  }

  function updateSliderVisual() {
    const max = Math.max(1, pages.length - 1);
    const pct = pages.length > 1 ? (currentPage / max) * 100 : 0;
    pageSlider.style.setProperty("--slider-pct", `${pct.toFixed(2)}%`);
  }

  function updateBookmarkUI() {
    const bookmarkPage = getBookmarkPageIndex();
    const isSavedHere = bookmarkPage !== null && bookmarkPage === currentPage;

    bookmarkTop.setAttribute("aria-pressed", String(isSavedHere));
    bookmarkTop.setAttribute(
      "aria-label",
      isSavedHere ? "Убрать закладку" : "Сохранить закладку"
    );
    bookmarkTop.classList.toggle("is-saved", isSavedHere);

    bookmarkBottom.setAttribute("aria-pressed", String(isSavedHere));
    bookmarkBottom.classList.toggle("is-saved", isSavedHere);
    const bottomLabel = bookmarkBottom.querySelector(".bookmark-label");
    if (bottomLabel) {
      bottomLabel.textContent = isSavedHere ? "Сохранено" : "Закладка";
    }

    if (bookmarkPage !== null) {
      goBookmarkBtn.disabled = false;
      goBookmarkLabel.textContent = `Перейти к закладке (стр. ${bookmarkPage + 1})`;
    } else {
      goBookmarkBtn.disabled = true;
      goBookmarkLabel.textContent = "Закладка не сохранена";
    }
  }

  function toggleBookmark() {
    if (!pages.length) return;
    const bookmarkPage = getBookmarkPageIndex();

    if (bookmarkPage === currentPage) {
      bookmarkOffset = null;
      localStorage.removeItem(BOOKMARK_KEY);
      showToast("Закладка снята");
    } else {
      bookmarkOffset = pages[currentPage].startOffset;
      localStorage.setItem(BOOKMARK_KEY, String(bookmarkOffset));
      showToast(`Закладка сохранена: стр. ${currentPage + 1}`);
    }
    updateBookmarkUI();
  }

  function updateActiveChapterItem() {
    const page = pages[currentPage];
    if (!page) return;
    const items = chaptersList.querySelectorAll(".chapter-item");
    items.forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.chapter === page.chapter);
    });
  }

  function renderParagraphHtml(para, isChapterStart, index) {
    const classes = [];
    if (isChapterStart && index === 0 && !para.isContinuation) {
      classes.push("is-dropcap-para");
    } else if (para.isContinuation) {
      classes.push("is-continuation");
    }
    const clsAttr = classes.length ? ` class="${classes.join(" ")}"` : "";
    return `<p${clsAttr}>${escapeHtml(para.text)}</p>`;
  }

  function renderPage(index, options = {}) {
    if (!pages.length) return;
    const { immediate = false } = options;

    currentPage = Math.max(0, Math.min(index, pages.length - 1));
    const page = pages[currentPage];

    const applyContent = () => {
      pageChapter.textContent = page.chapter.replace(/\.$/, "");
      pageText.innerHTML = page.paragraphs
        .map((para, idx) => renderParagraphHtml(para, page.isChapterStart, idx))
        .join("");

      pageNumber.textContent = `${currentPage + 1} / ${pages.length}`;
      progressLabel.textContent = `${formatShortChapter(page.chapter)} · ${currentPage + 1} / ${pages.length}`;
      pageSlider.value = String(currentPage);
      updateSliderVisual();

      prevBtn.disabled = currentPage === 0;
      nextBtn.disabled = currentPage === pages.length - 1;

      localStorage.setItem(PAGE_KEY, String(currentPage));
      localStorage.setItem(OFFSET_KEY, String(page.startOffset));
      updateBookmarkUI();
      updateActiveChapterItem();
      pageText.classList.remove("is-changing");
    };

    window.clearTimeout(pageRenderTimer);
    if (immediate) {
      applyContent();
      return;
    }

    pageText.classList.add("is-changing");
    pageRenderTimer = window.setTimeout(applyContent, 100);
  }

  function parseBookItems(rawText) {
    const lines = rawText
      .replace(/\r/g, "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    const items = [];
    let charOffset = 0;

    for (const originalLine of lines) {
      const line = originalLine
        .replace(/^#+\s*/, "")
        .replace(/\*\*/g, "")
        .replace(/__/g, "")
        .replace(/^\*+|_+$/g, "")
        .trim();

      if (!line) continue;
      if (/^The Garden\.docx$/i.test(line)) continue;
      if (/^[-*_]{3,}$/.test(line)) continue;

      if (/^Глава\s+\d+\s*[:：.]?\s*.*$/i.test(line)) {
        items.push({ type: "chapter", title: line, offset: charOffset });
      } else {
        items.push({ type: "para", text: line, offset: charOffset });
      }

      charOffset += line.length + 1;
    }

    return items;
  }

  /* Разбивает текст книги на страницы точно под высоту области чтения */
  function makePages(rawText) {
    const items = parseBookItems(rawText);
    const maxHeight = Math.max(200, computePageTextHeight() - 4);

    const parchmentContent = document.querySelector(".parchment-content");
    const measureEl = document.createElement("div");
    measureEl.className = "page-text page-text-measure";
    measureEl.setAttribute("aria-hidden", "true");
    parchmentContent.appendChild(measureEl);

    const result = [];
    let chapter = "The Garden";
    let currentParagraphs = [];
    let currentStartOffset = 0;
    let isNextChapterStart = true;

    function createParaElement(text, isContinuation, isFirstOnChapterStart) {
      const p = document.createElement("p");
      if (isFirstOnChapterStart && !isContinuation) {
        p.className = "is-dropcap-para";
      } else if (isContinuation) {
        p.className = "is-continuation";
      }
      p.textContent = text;
      return p;
    }

    function finishPage() {
      if (!currentParagraphs.length) return;
      result.push({
        chapter,
        paragraphs: currentParagraphs,
        isChapterStart: isNextChapterStart,
        startOffset: currentStartOffset
      });
      isNextChapterStart = false;
      currentParagraphs = [];
      measureEl.innerHTML = "";
    }

    function pushChunk(paraObj, offset) {
      if (currentParagraphs.length === 0) {
        currentStartOffset = offset;
      }
      const isFirstDrop = isNextChapterStart && currentParagraphs.length === 0;
      const pEl = createParaElement(paraObj.text, paraObj.isContinuation, isFirstDrop);
      measureEl.appendChild(pEl);
      currentParagraphs.push(paraObj);
      return pEl;
    }

    function addParagraph(text, offset, isContinuation = false) {
      let remainingText = text;
      let remainingOffset = offset;
      let continuationFlag = isContinuation;

      while (remainingText) {
        const isFirstDrop = isNextChapterStart && currentParagraphs.length === 0;
        const testEl = createParaElement(remainingText, continuationFlag, isFirstDrop);
        measureEl.appendChild(testEl);

        if (measureEl.scrollHeight <= maxHeight) {
          if (currentParagraphs.length === 0) {
            currentStartOffset = remainingOffset;
          }
          currentParagraphs.push({
            text: remainingText,
            isContinuation: continuationFlag
          });
          break;
        }

        // Абзац целиком не поместился — ищем сколько слов влезет на текущую страницу
        measureEl.removeChild(testEl);
        const words = remainingText.split(/\s+/);

        if (words.length <= 1) {
          if (currentParagraphs.length > 0) {
            finishPage();
            continue;
          }
          pushChunk({ text: remainingText, isContinuation: continuationFlag }, remainingOffset);
          finishPage();
          break;
        }

        const probeEl = createParaElement("", continuationFlag, isFirstDrop);
        measureEl.appendChild(probeEl);

        let low = 1;
        let high = words.length - 1;
        let bestCount = 0;

        while (low <= high) {
          const mid = (low + high) >> 1;
          probeEl.textContent = words.slice(0, mid).join(" ");
          if (measureEl.scrollHeight <= maxHeight) {
            bestCount = mid;
            low = mid + 1;
          } else {
            high = mid - 1;
          }
        }

        measureEl.removeChild(probeEl);

        // Если на странице остаётся меньше 4 слов и уже есть текст — переносим весь абзац целиком
        if (bestCount < 4 && currentParagraphs.length > 0) {
          finishPage();
          continue;
        }

        const takeCount = Math.max(1, bestCount);
        const headText = words.slice(0, takeCount).join(" ");
        const tailText = words.slice(takeCount).join(" ");

        pushChunk({ text: headText, isContinuation: continuationFlag }, remainingOffset);
        finishPage();

        remainingOffset += headText.length + 1;
        remainingText = tailText;
        continuationFlag = true;
      }
    }

    for (const item of items) {
      if (item.type === "chapter") {
        finishPage();
        chapter = item.title;
        isNextChapterStart = true;
        currentStartOffset = item.offset;
      } else {
        addParagraph(item.text, item.offset, false);
      }
    }

    finishPage();
    parchmentContent.removeChild(measureEl);
    return result;
  }

  function buildChaptersMenu() {
    chaptersList.innerHTML = "";
    chapters = [];
    const seen = new Map();

    pages.forEach((page, index) => {
      if (!seen.has(page.chapter)) {
        seen.set(page.chapter, index);
        chapters.push({ title: page.chapter, firstPage: index });
      }
    });

    chapters.forEach(({ title, firstPage }) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chapter-item";
      btn.dataset.chapter = title;
      btn.setAttribute("role", "menuitem");

      const nameSpan = document.createElement("span");
      nameSpan.textContent = title.replace(/\.$/, "");

      const pageSpan = document.createElement("span");
      pageSpan.className = "chapter-item-page";
      pageSpan.textContent = `стр. ${firstPage + 1}`;

      btn.append(nameSpan, pageSpan);
      btn.addEventListener("click", () => {
        closePopovers();
        renderPage(firstPage, { immediate: true });
        document.getElementById("reading").scrollIntoView({ behavior: "smooth" });
      });

      chaptersList.appendChild(btn);
    });

    pageSlider.min = "0";
    pageSlider.max = String(Math.max(0, pages.length - 1));
    pageSlider.step = "1";
  }

  function repaginateKeepingPosition() {
    if (!rawBookText) return;
    const anchorOffset = pages[currentPage] ? pages[currentPage].startOffset : 0;
    pages = makePages(rawBookText);
    buildChaptersMenu();
    renderPage(findPageByOffset(anchorOffset), { immediate: true });
  }

  function changeFont(delta) {
    fontSize = Math.max(14, Math.min(24, fontSize + delta));
    localStorage.setItem(FONT_KEY, String(fontSize));
    applyTypography();
    repaginateKeepingPosition();
  }

  function changeLineHeight(delta) {
    lineHeight = Math.max(1.22, Math.min(1.85, Math.round((lineHeight + delta) * 100) / 100));
    localStorage.setItem(LINE_KEY, lineHeight.toFixed(2));
    applyTypography();
    repaginateKeepingPosition();
  }

  async function extractBookText() {
    if (window.mammoth && window.location.protocol !== "file:") {
      try {
        const response = await fetch("The%20Garden.docx");
        if (response.ok) {
          const arrayBuffer = await response.arrayBuffer();
          const extracted = await mammoth.extractRawText({ arrayBuffer });
          if (extracted && extracted.value && extracted.value.trim()) {
            return extracted.value;
          }
        }
      } catch (err) {
        console.warn("DOCX fetch fallback to embedded book-data.js:", err);
      }
    }

    if (typeof window.THE_GARDEN_TEXT === "string" && window.THE_GARDEN_TEXT.trim()) {
      return window.THE_GARDEN_TEXT;
    }

    throw new Error("Не удалось загрузить текст из The Garden.docx или book-data.js.");
  }

  async function loadBook() {
    applyTypography();
    pageText.innerHTML = "<p>Загружаю текст книги…</p>";

    try {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }

      rawBookText = await extractBookText();
      pages = makePages(rawBookText);
      if (!pages.length) {
        throw new Error("В документе не найден текст.");
      }

      buildChaptersMenu();
      const savedOffset = localStorage.getItem(OFFSET_KEY);
      const startPage =
        savedOffset !== null && !Number.isNaN(Number(savedOffset))
          ? findPageByOffset(Number(savedOffset))
          : Number(localStorage.getItem(PAGE_KEY)) || 0;

      renderPage(startPage, { immediate: true });
    } catch (error) {
      console.error(error);
      pageText.innerHTML = `
        <p>Не получилось загрузить книгу.</p>
        <p>${escapeHtml(error.message)}</p>
      `;
    }
  }

  /* Всплывающие панели шапки */
  function closePopovers() {
    chaptersMenu.classList.remove("is-open");
    chaptersToggle.setAttribute("aria-expanded", "false");
    settingsPanel.classList.remove("is-open");
    settingsToggle.setAttribute("aria-expanded", "false");
  }

  chaptersToggle.addEventListener("click", (event) => {
    event.stopPropagation();
    const willOpen = !chaptersMenu.classList.contains("is-open");
    closePopovers();
    if (willOpen) {
      chaptersMenu.classList.add("is-open");
      chaptersToggle.setAttribute("aria-expanded", "true");
    }
  });

  settingsToggle.addEventListener("click", (event) => {
    event.stopPropagation();
    const willOpen = !settingsPanel.classList.contains("is-open");
    closePopovers();
    if (willOpen) {
      settingsPanel.classList.add("is-open");
      settingsToggle.setAttribute("aria-expanded", "true");
    }
  });

  document.addEventListener("click", (event) => {
    if (!event.target.closest(".dropdown-wrap")) {
      closePopovers();
    }
  });

  /* Кнопки управления чтением */
  document.getElementById("brandLink").addEventListener("click", (event) => {
    event.preventDefault();
    closePopovers();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  document.getElementById("scrollToBook").addEventListener("click", () => {
    document.getElementById("reading").scrollIntoView({ behavior: "smooth" });
  });

  prevBtn.addEventListener("click", () => {
    renderPage(currentPage - 1);
  });

  nextBtn.addEventListener("click", () => {
    renderPage(currentPage + 1);
  });

  pageSlider.addEventListener("input", (event) => {
    renderPage(Number(event.target.value), { immediate: true });
  });

  bookmarkTop.addEventListener("click", toggleBookmark);
  bookmarkBottom.addEventListener("click", toggleBookmark);

  goBookmarkBtn.addEventListener("click", () => {
    const bookmarkPage = getBookmarkPageIndex();
    if (bookmarkPage !== null) {
      closePopovers();
      renderPage(bookmarkPage, { immediate: true });
      document.getElementById("reading").scrollIntoView({ behavior: "smooth" });
      showToast(`Открыта закладка: стр. ${bookmarkPage + 1}`);
    }
  });

  document.getElementById("fontDown").addEventListener("click", () => changeFont(-1));
  document.getElementById("fontUp").addEventListener("click", () => changeFont(1));
  document.getElementById("fontDownBottom").addEventListener("click", () => changeFont(-1));
  document.getElementById("fontUpBottom").addEventListener("click", () => changeFont(1));

  document.getElementById("lineDown").addEventListener("click", () => changeLineHeight(-0.05));
  document.getElementById("lineUp").addEventListener("click", () => changeLineHeight(0.05));

  /* Горячие клавиши */
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closePopovers();
      return;
    }

    const activeTag = document.activeElement?.tagName;
    if (activeTag === "INPUT" || activeTag === "TEXTAREA" || activeTag === "SELECT") {
      return;
    }

    if (event.key === "ArrowLeft" || event.key === "PageUp") {
      event.preventDefault();
      renderPage(currentPage - 1);
    } else if (event.key === "ArrowRight" || event.key === "PageDown") {
      event.preventDefault();
      renderPage(currentPage + 1);
    }
  });

  /* Переход атмосферы при прокрутке: светлый сад -> тёмный лес */
  let heroProgress = 0;

  function updateAtmosphere() {
    const scrollLimit = Math.max(1, window.innerHeight * 0.72);
    heroProgress = Math.min(1, Math.max(0, window.scrollY / scrollLimit));

    document.documentElement.style.setProperty("--hero-progress", heroProgress.toFixed(3));
    topbar.classList.toggle("is-scrolled", window.scrollY > 40);
    readerDock.classList.toggle("is-visible", heroProgress > 0.35);
  }

  window.addEventListener("scroll", updateAtmosphere, { passive: true });
  window.addEventListener("resize", () => {
    updateAtmosphere();
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(repaginateKeepingPosition, 160);
  });

  /* Эффект появления страницы из зарослей */
  const pageObserver = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        pageShell.classList.add("is-visible");
        pageObserver.disconnect();
      }
    },
    { threshold: 0.08 }
  );
  pageObserver.observe(pageShell);

  /* Светлячки в тёмном лесу */
  function initFireflies() {
    const canvas = document.getElementById("firefliesCanvas");
    if (!canvas) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ctx = canvas.getContext("2d");
    let width = 0;
    let height = 0;

    function resizeCanvas() {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    }

    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);

    const particles = Array.from({ length: 28 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.2 + Math.random() * 2.2,
      vx: (Math.random() - 0.5) * 0.25,
      vy: -0.12 - Math.random() * 0.28,
      phase: Math.random() * Math.PI * 2,
      speed: 0.015 + Math.random() * 0.025
    }));

    function tick() {
      ctx.clearRect(0, 0, width, height);

      if (heroProgress > 0.15) {
        for (const p of particles) {
          p.x += p.vx + Math.sin(p.phase * 0.7) * 0.15;
          p.y += p.vy;
          p.phase += p.speed;

          if (p.y < -10) p.y = height + 10;
          if (p.x < -10) p.x = width + 10;
          if (p.x > width + 10) p.x = -10;

          const glow = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(p.phase));
          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 5);
          grad.addColorStop(0, `rgba(255, 232, 165, ${glow})`);
          grad.addColorStop(1, "rgba(255, 232, 165, 0)");

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      window.requestAnimationFrame(tick);
    }

    window.requestAnimationFrame(tick);
  }

  updateAtmosphere();
  initFireflies();
  loadBook();
})();
