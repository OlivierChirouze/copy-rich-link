// ==UserScript==
// @name         Gerrit Copy Rich Link with Commit Title
// @namespace    http://tampermonkey.net/
// @version      1.4
// @description  Copy rich links to the current change and Markdown links from change lists and relation chains.
// @author       Olivier Chirouze
// @match        https://review.*.in/*
// @grant        none
// @updateURL    https://raw.githubusercontent.com/OlivierChirouze/copy-rich-link/refs/heads/main/src/gerrit-rich-link.js
// ==/UserScript==

(function () {
    'use strict';

    console.log('🚀 Tampermonkey Gerrit script started');

    let observer;
    let lastRun = 0;
    let lastUrl = window.location.href;
    const throttleDelay = 500;
    const buttonId = 'copyWithTitleBtnGerrit';
    const btnLabel = 'Copy rich HTML and Markdown link with commit title';
    const changeDetailCache = new Map();

    function getChangeNumberFromUrl(url = window.location.href) {
        const parsedUrl = new URL(url);
        const match = parsedUrl.pathname.match(/\/c\/.+\/\+\/(\d+)(?:\/|$)/);
        return match ? match[1] : '';
    }

    function isGerritChangeView() {
        return getChangeNumberFromUrl() !== '';
    }

    async function getGerritInfo() {
        const shortURL = window.location.href;
        const commitId = getChangeNumberFromUrl(shortURL);
        let commitTitle = '';
        let commitTitleEl = findCommitTitleElement();

        if (commitTitleEl) {
            commitTitle = commitTitleEl.textContent.trim();
        }

        const cachedTitle = getCachedCommitTitle(commitId);
        if (cachedTitle) {
            commitTitle = cachedTitle;
        }

        if (commitId && (!commitTitle || isLikelySearchTitle(commitTitle))) {
            commitTitle = await getCommitTitleFromGerrit(commitId);
        }

        if (!commitTitle) {
            commitTitle = getCommitTitleFromDocument();
        }

        if (!commitTitleEl) {
            commitTitleEl = findDeep('#app-element gr-change-view') ||
                document.querySelector('header') ||
                document.querySelector('nav') ||
                document.body;
        }

        return {
            commitId,
            commitTitle: cleanCommitTitle(commitTitle, commitId),
            shortURL,
            commitTitleEl
        };
    }

    function getCachedCommitTitle(commitId) {
        const detail = changeDetailCache.get(commitId);
        return detail?.subject?.trim() || '';
    }

    async function getCommitTitleFromGerrit(commitId) {
        const detail = await fetchChangeDetail(commitId).catch((err) => {
            console.warn('⚠️ Could not fetch Gerrit change details:', err);
            return null;
        });

        return detail?.subject?.trim() || '';
    }

    async function fetchChangeDetail(commitId) {
        if (changeDetailCache.has(commitId)) {
            return changeDetailCache.get(commitId);
        }

        const response = await fetch(`/changes/${encodeURIComponent(commitId)}/detail`, {
            credentials: 'same-origin',
            headers: {
                Accept: 'application/json'
            }
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const detail = JSON.parse((await response.text()).replace(/^\)\]\}'\s*/, ''));
        changeDetailCache.set(commitId, detail);
        return detail;
    }

    function warmChangeDetailCache(commitId) {
        if (commitId && !changeDetailCache.has(commitId)) {
            fetchChangeDetail(commitId).catch((err) => {
                console.warn('⚠️ Could not warm Gerrit change details:', err);
            });
        }
    }

    function findCommitTitleElement() {
        return findDeep('.headerSubject') ||
            findDeep('.changeSubject') ||
            findDeep('h2.changeSubject') ||
            findDeep('h2[data-change-subject]') ||
            findDeep('h2') ||
            findDeep('.commit-message') ||
            findVisibleTitleCandidate();
    }

    function findVisibleTitleCandidate() {
        const h2s = findAllDeep('h2');
        for (const h2 of h2s) {
            if (isVisible(h2) && h2.textContent.trim().length > 0) {
                return h2;
            }
        }

        const candidates = findAllDeep('[class]').filter(
            (el) => isVisible(el) &&
                /subject|title|commit/i.test(el.className) &&
                el.textContent.trim().length > 0
        );

        return candidates[0] || null;
    }

    function getCommitTitleFromDocument() {
        return document.title
            .replace(/(.*) \((.*)\) · Gerrit Code Review/, '$1')
            .replace(/\s*[·-]\s*Gerrit Code Review\s*$/i, '');
    }

    function cleanTitle(title) {
        return String(title || '')
            .replace(/\s*[·-]\s*Gerrit Code Review\s*$/i, '')
            .trim();
    }

    function cleanCommitTitle(title, commitId) {
        const cleanedTitle = cleanTitle(title);
        if (!commitId) {
            return cleanedTitle;
        }

        return cleanedTitle
            .replace(new RegExp(`^${escapeRegExp(commitId)}\\s*[-–—:]\\s*`), '')
            .trim();
    }

    function isLikelySearchTitle(title) {
        return /\b(owner|reviewer|is|status|project|branch|topic|message|file|label):/i.test(title);
    }

    function escapeRegExp(text) {
        return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    function tryInjectButton() {
        const now = Date.now();
        if (now - lastRun < throttleDelay) {
            return;
        }
        lastRun = now;

        if (lastUrl !== window.location.href) {
            lastUrl = window.location.href;
            removeExistingButton();
        }

        if (!isGerritChangeView()) {
            removeExistingButton();
            return;
        }

        warmChangeDetailCache(getChangeNumberFromUrl());

        const commitTitleEl = findCommitTitleElement() ||
            findDeep('#app-element gr-change-view') ||
            document.body;

        if (!commitTitleEl) {
            console.log('⏳ Waiting for Gerrit commit title...');
            return;
        }

        if (findExistingButton()) {
            console.log('✅ Button already exists (Gerrit)');
            return;
        }

        injectButton('🚀', commitTitleEl);
    }

    function injectButton(emoji, targetEl) {
        const newBtn = document.createElement('button');
        newBtn.id = buttonId;
        newBtn.innerText = '🔗';
        newBtn.title = btnLabel;
        newBtn.setAttribute('aria-label', btnLabel);
        newBtn.style.marginLeft = '8px';
        newBtn.style.cursor = 'pointer';
        newBtn.style.background = 'none';
        newBtn.style.border = 'none';
        newBtn.style.padding = '0';
        newBtn.style.fontSize = '16px';
        newBtn.style.lineHeight = '1';
        newBtn.style.color = '#42526E';
        newBtn.style.transition = 'color 0.2s ease';

        newBtn.onmouseenter = () => {
            newBtn.style.color = '#0052CC';
        };
        newBtn.onmouseleave = () => {
            newBtn.style.color = '#42526E';
        };

        newBtn.onclick = async () => {
            await copyCurrentGerritLink(newBtn, emoji);
        };

        targetEl.appendChild(newBtn);
        console.log('🎯 Button injected:', buttonId);
    }

    async function copyCurrentGerritLink(button, successEmoji) {
        try {
            const {commitId, commitTitle, shortURL} = await getGerritInfo();
            if (!commitId || !commitTitle) {
                console.warn('⚠️ Gerrit change title not found');
                return;
            }

            const markdownLink = await copyRichGerritLink(commitId, commitTitle, shortURL);

            console.log('✅ Rich link copied');
            showCopyConfirmation(markdownLink);
            flashButton(button, successEmoji);
        } catch (err) {
            console.error('❌ Clipboard error:', err);
        }
    }

    async function copyRichGerritLink(changeNumber, title, url) {
        const linkText = `${changeNumber} - ${title}`;
        const htmlLink = `<a href="${escapeHtmlAttribute(url)}">${escapeHtmlText(useFakeDot(linkText))}</a>`;
        const markdownLink = `[${escapeMarkdown(linkText)}](${escapeMarkdownUrl(url)})`;
        await navigator.clipboard.write([
            new ClipboardItem({
                'text/html': new Blob([htmlLink], {type: 'text/html'}),
                'text/plain': new Blob([markdownLink], {type: 'text/plain'})
            })
        ]);
        return markdownLink;
    }

    let copyConfirmation = null;
    let copyConfirmationTimer = null;

    function showCopyConfirmation(value) {
        if (!copyConfirmation) {
            copyConfirmation = document.createElement('div');
            copyConfirmation.setAttribute('role', 'status');
            copyConfirmation.setAttribute('aria-live', 'polite');
            Object.assign(copyConfirmation.style, {
                position: 'fixed', top: '16px', left: '50%',
                transform: 'translateX(-50%)', zIndex: '2147483647',
                boxSizing: 'border-box', width: 'max-content', maxWidth: 'min(90vw, 680px)',
                padding: '12px 16px', border: '1px solid #dadce0',
                borderRadius: '8px', background: '#fff', color: '#202124',
                boxShadow: '0 4px 16px rgba(0,0,0,.2)',
                font: '13px/1.4 Arial, sans-serif', overflowWrap: 'anywhere'
            });
            document.body.appendChild(copyConfirmation);
        }
        copyConfirmation.textContent = `Copied: ${value}`;
        clearTimeout(copyConfirmationTimer);
        copyConfirmationTimer = setTimeout(() => {
            copyConfirmation?.remove();
            copyConfirmation = null;
            copyConfirmationTimer = null;
        }, 2500);
    }

    function flashButton(button, emoji) {
        if (!button) {
            return;
        }

        button.innerText = emoji;
        setTimeout(() => {
            button.innerText = '🔗';
        }, 1500);
    }

    // This is a fake dot to prevent Slack from converting part of the title to a
    // nested link inside the copied rich link, for example in "ASP.net".
    function useFakeDot(title) {
        return title.replace(/(\w)\.(\w)/g, '$1․$2');
    }

    function escapeMarkdown(text) {
        return text.replace(/([\\[\]])/g, '\\$1');
    }

    function escapeMarkdownUrl(url) {
        return url.replace(/\)/g, '%29');
    }

    function escapeHtmlText(text) {
        return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    function escapeHtmlAttribute(text) {
        return escapeHtmlText(text).replace(/"/g, '&quot;');
    }

    function findExistingButton() {
        return findDeep(`#${buttonId}`);
    }

    function removeExistingButton() {
        const existingButton = findExistingButton();
        if (existingButton) {
            existingButton.remove();
        }
    }

    function findDeep(selector, root = document) {
        const directMatch = root.querySelector?.(selector);
        if (directMatch) {
            return directMatch;
        }

        for (const child of root.querySelectorAll?.('*') || []) {
            if (child.shadowRoot) {
                const match = findDeep(selector, child.shadowRoot);
                if (match) {
                    return match;
                }
            }
        }

        return null;
    }

    function findAllDeep(selector, root = document, matches = []) {
        matches.push(...(root.querySelectorAll?.(selector) || []));

        for (const child of root.querySelectorAll?.('*') || []) {
            if (child.shadowRoot) {
                findAllDeep(selector, child.shadowRoot, matches);
            }
        }

        return matches;
    }

    function isVisible(el) {
        return el.offsetParent !== null || el.getClientRects().length > 0;
    }

    function scheduleInjectButton() {
        setTimeout(tryInjectButton, throttleDelay);
    }

    function patchHistoryNavigation() {
        const originalPushState = history.pushState;
        history.pushState = function (...args) {
            const result = originalPushState.apply(this, args);
            scheduleInjectButton();
            return result;
        };

        const originalReplaceState = history.replaceState;
        history.replaceState = function (...args) {
            const result = originalReplaceState.apply(this, args);
            scheduleInjectButton();
            return result;
        };

        window.addEventListener('popstate', scheduleInjectButton);
    }

    // A userscript cannot extend the browser's native menu. Replace it only on
    // Gerrit change links; Shift+right-click keeps the browser menu available.
    let contextMenu = null;

    // Relation-chain links contain a slot; textContent on the anchor does not
    // include the title assigned to that slot from the enclosing component.
    function renderedText(node) {
        if (node instanceof HTMLSlotElement) {
            const assigned = node.assignedNodes({flatten: true});
            if (assigned.length) return assigned.map(renderedText).join('');
        }
        if (node.nodeType === Node.TEXT_NODE) return node.textContent || '';
        return Array.from(node.childNodes, renderedText).join('');
    }

    function getChangeLink(event) {
        const path = event.composedPath();
        // Gerrit renders related changes as a component whose title is slotted
        // into an anchor in its shadow root. Its change and href properties also
        // let us resolve the link when the event targets the slotted content.
        const related = path.find(node => node instanceof Element &&
            node.localName === 'gr-related-change');
        const anchors = path.filter(node => node instanceof HTMLAnchorElement && node.href);
        if (related) {
            const anchor = related.shadowRoot?.querySelector('a[href]');
            if (anchor && !anchors.includes(anchor)) anchors.push(anchor);
        }
        const candidates = anchors.map(anchor => ({href: anchor.href, anchor}));
        if (related?.href) candidates.push({href: related.href, anchor: null});

        for (const {href, anchor} of candidates) {
            let url;
            try {
                url = new URL(href, window.location.href);
            } catch (_) {
                continue;
            }
            if (url.origin !== window.location.origin) continue;
            const route = url.hash.startsWith('#/c/') ? url.hash.slice(1) : url.pathname;
            const match = route.match(/^\/c\/(?:.+?\/\+\/)?(\d+)(?:\/|$)/);
            if (!match) continue;

            const changeNumber = match[1];
            const relatedChange = related?.change;
            let title = relatedChange?.commit?.subject || relatedChange?.subject ||
                (anchor ? renderedText(anchor) : '') ||
                related?.querySelector('[slot="name"]')?.textContent || '';
            title = title.replace(/\s+/g, ' ').trim();
            // Some change tables link the change number as well as the subject.
            if (!title || title === changeNumber || /^#?\d+$/.test(title)) {
                const row = anchor?.closest('tr, [role="row"], gr-change-list-item');
                const subject = row?.querySelector('.subject a, a.subject, [data-change-subject]');
                title = subject?.textContent.replace(/\s+/g, ' ').trim() ||
                    getCachedCommitTitle(changeNumber) || title;
            }
            title = cleanCommitTitle(title, changeNumber);
            if (!title || title === changeNumber || /^#?\d+$/.test(title)) continue;
            return {url: url.href, changeNumber, title};
        }
        return null;
    }

    function closeContextMenu() {
        contextMenu?.remove();
        contextMenu = null;
    }

    function showContextMenu(event, change) {
        closeContextMenu();
        const menu = document.createElement('div');
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', 'Change link actions');
        Object.assign(menu.style, {
            position: 'fixed', zIndex: '2147483647', padding: '4px',
            background: '#fff', color: '#202124', border: '1px solid #dadce0',
            borderRadius: '6px', boxShadow: '0 4px 12px rgba(0,0,0,.2)',
            font: '13px Arial, sans-serif'
        });
        function addMenuItem(label, copy) {
            const item = document.createElement('button');
            item.type = 'button';
            item.setAttribute('role', 'menuitem');
            item.textContent = label;
            Object.assign(item.style, {
                display: 'block', width: '100%', border: '0', borderRadius: '3px', padding: '8px 12px',
                background: 'transparent', color: 'inherit', cursor: 'pointer',
                font: 'inherit', textAlign: 'left', whiteSpace: 'nowrap'
            });
            item.addEventListener('mouseenter', () => { item.style.background = '#e8f0fe'; });
            item.addEventListener('mouseleave', () => { item.style.background = 'transparent'; });
            item.addEventListener('click', async () => {
                try {
                    const copiedValue = await copy();
                    closeContextMenu();
                    showCopyConfirmation(copiedValue);
                } catch (error) {
                    console.error('Could not copy link:', error);
                    item.textContent = 'Copy failed — try again';
                }
            });
            menu.appendChild(item);
            return item;
        }
        const item = addMenuItem('Copy Markdown link', () =>
            copyRichGerritLink(change.changeNumber, change.title, change.url));
        addMenuItem('Copy link', async () => {
            await navigator.clipboard.writeText(change.url);
            return change.url;
        });
        document.body.appendChild(menu);
        contextMenu = menu;
        menu.style.left = `${Math.max(0, Math.min(event.clientX, window.innerWidth - menu.offsetWidth))}px`;
        menu.style.top = `${Math.max(0, Math.min(event.clientY, window.innerHeight - menu.offsetHeight))}px`;
        item.focus();
    }

    document.addEventListener('contextmenu', (event) => {
        closeContextMenu();
        if (event.shiftKey) return;
        const change = getChangeLink(event);
        if (!change) return;
        event.preventDefault();
        showContextMenu(event, change);
    }, true);
    document.addEventListener('pointerdown', (event) => {
        if (contextMenu && !event.composedPath().includes(contextMenu)) closeContextMenu();
    }, true);
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') closeContextMenu();
    }, true);
    window.addEventListener('scroll', closeContextMenu, true);
    window.addEventListener('resize', closeContextMenu);

    observer = new MutationObserver(() => {
        tryInjectButton();
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true
    });

    patchHistoryNavigation();
    tryInjectButton();

    document.addEventListener('keydown', async (e) => {
        if (e.ctrlKey && e.shiftKey && e.code === 'KeyC' && !e.altKey && !e.metaKey) {
            e.preventDefault();
            const copyLinkBtn = findExistingButton();
            await copyCurrentGerritLink(copyLinkBtn, '🚀');
            console.log('🔗 Copy link triggered by Ctrl+Shift+C');
        }
    });
})();
