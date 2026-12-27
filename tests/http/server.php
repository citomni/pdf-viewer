<?php
declare(strict_types=1);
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

namespace CitOmni\PdfViewer\Tests\Http;

use function CitOmni\PdfViewer\Tests\Support\autoload;

/*
 * Built-in web server router for tests/http/run.php. Not a suite of its own.
 *
 * Every request runs the real CitOmni HTTP kernel, loaded by autoload(), for the
 * application root above the document root, with this package enabled as a provider
 * (see writeApp()).
 *
 * Request headers (test settings):
 * - X-Test-Base: <path>   Mount path of the app, e.g. "/sub". CITOMNI_PUBLIC_ROOT_URL is
 *                         http://<Host><path>; SCRIPT_NAME is <path>/index.php.
 * - X-Test-Buffer: 1      Start an output buffer that PHP can neither remove nor empty before
 *                         the kernel, as a php.ini setting or an extension can.
 * - X-Test-Printed: <text>
 *                         Print the text into that buffer.
 */

if (\PHP_SAPI !== 'cli-server') {
	throw new \RuntimeException('Built-in web server router only.');
}

$publicDir = (string)$_SERVER['DOCUMENT_ROOT'];
$base = (string)($_SERVER['HTTP_X_TEST_BASE'] ?? '');

\define('CITOMNI_START_NS', \hrtime(true));
\define('CITOMNI_ENVIRONMENT', 'prod');
\define('CITOMNI_PUBLIC_PATH', $publicDir);
\define('CITOMNI_APP_PATH', \dirname($publicDir));
\define('CITOMNI_PUBLIC_ROOT_URL', 'http://' . $_SERVER['HTTP_HOST'] . $base);
$_SERVER['SCRIPT_NAME'] = $base . '/index.php';

require \dirname(__DIR__) . '/support/fixtures.php';
autoload();

if (isset($_SERVER['HTTP_X_TEST_BUFFER'])) {
	\set_time_limit(5); // A request that goes on forever fails its case and does not hang the suite.
	\ob_start(null, 0, \PHP_OUTPUT_HANDLER_FLUSHABLE);
	echo $_SERVER['HTTP_X_TEST_PRINTED'] ?? '';
}

\CitOmni\Http\Kernel::run($publicDir);
