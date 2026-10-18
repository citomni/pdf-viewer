/*
 * This file is part of the CitOmni framework.
 * Low overhead, high performance, ready for anything.
 *
 * For more information, visit https://github.com/citomni
 *
 * Copyright (c) 2012-present Lars Grove Mortensen
 * SPDX-License-Identifier: MIT
 *
 * For full copyright, trademark, and license information,
 * please see the LICENSE file distributed with this source code.
 */

// PdfViewerHost's inactivity timeout against a stand-in frame. Node has no DOM, so this file
// provides the few globals the host touches (Element, window, document, navigator), answers
// the handshake as the reader does and talks to the host over a real MessageChannel.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PdfViewerHost } from '../../assets/host/pdf-viewer.mjs';

const CHROME = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const INACTIVITY_MS = 100;

globalThis.Worker ??= class {};
globalThis.Element = class {
	append(child) {
		this.child = child;
	}
};
globalThis.window = Object.assign(new EventTarget(), { location: { origin: 'https://app.test' } });
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: CHROME, platform: 'Linux x86_64', maxTouchPoints: 0 }, configurable: true });

/** The frame the host created last. */
let frame = null;
globalThis.document = {
	createElement() {
		frame = {
			setAttribute() {},
			addEventListener() {},
			remove() {},
			contentWindow: {
				postMessage(message, target, transfer) {
					frame.port = transfer[0];
				},
			},
		};
		return frame;
	},
};

const config = () => ({
	version: 1,
	bundle: '0123456789ab',
	appOrigin: 'https://app.test',
	frameUrl: 'https://app.test/_pdf-viewer/frame/0123456789ab',
	assetBase: 'https://app.test/_pdf-viewer/assets/0123456789ab/',
	frameTitle: 'Document',
	limits: { maxPages: 1000, maxTextItemsPerPage: 20000, maxItemTextLength: 2000, maxFileBytes: 52428800 },
	timeouts: { readyMs: 10000, startAfterLoadMs: 10000, inactivityMs: INACTIVITY_MS, openMs: 10000, ocrPageMs: 10000 },
	ocrLanguages: ['dan', 'eng'],
	preload: 'never',
	engines: { chromium: true, webkit: false, gecko: false },
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Open a document and answer the handshake as the reader does.
 *
 * @returns {Promise<{host: PdfViewerHost, errors: object[], progress: (stage: string, extra?: object) => void, close: () => void}>}
 */
async function connected() {
	const host = new PdfViewerHost({ container: new Element(), config: config() });
	const errors = [];
	host.addEventListener('error', (e) => errors.push(e.detail));
	host.open({ bytes: new ArrayBuffer(8), mime: 'application/pdf' });
	const ready = new Event('message');
	Object.defineProperties(ready, {
		data: { value: { type: 'ready', nonce: frame.src.split('#n=')[1] } },
		source: { value: frame.contentWindow },
		origin: { value: 'null' },
	});
	window.dispatchEvent(ready);
	const port = frame.port;
	const { jobId } = await new Promise((resolve) => {
		port.onmessage = (e) => {
			if (e.data.type === 'open') {
				resolve(e.data);
			}
		};
	});
	return {
		host,
		errors,
		progress: (stage, extra = {}) => port.postMessage({ type: 'progress', jobId, stage, ...extra }),
		close: () => {
			host.destroy();
			port.close();
		},
	};
}

test('a frame that reported idle may stay silent, also after a late rendered, view or diag message', async () => {
	const { host, errors, progress, close } = await connected();
	try {
		progress('idle');
		progress('rendered', { page: 1, ms: 12 });
		progress('view', { page: 1 });
		progress('diag', { events: [], dropped: 0 });
		await sleep(3 * INACTIVITY_MS);
		assert.deepEqual(errors, []);
		assert.equal(host.current?.state, 'open');
	} finally {
		close();
	}
});

test('a working frame that goes silent times out, before its first idle and again after busy', async () => {
	const first = await connected();
	try {
		first.progress('received', { bytes: 8 });
		await sleep(3 * INACTIVITY_MS);
		assert.deepEqual(first.errors.map((e) => [e.code, e.detail, e.terminal]), [['timeout', 'inactivity', true]]);
	} finally {
		first.close();
	}

	const second = await connected();
	try {
		second.progress('idle');
		second.progress('busy', { page: 1 });
		await sleep(3 * INACTIVITY_MS);
		assert.deepEqual(second.errors.map((e) => [e.code, e.detail, e.terminal]), [['timeout', 'inactivity', true]]);
		assert.equal(second.host.current, null);
	} finally {
		second.close();
	}
});
