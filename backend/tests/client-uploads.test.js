const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const dataRoutes = require('../routes/data');

test('client photo upload stores the image under a temporary customer-media directory', async t => {
  const mediaDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'orca-client-photo-'));
  const previousMediaDirectory = process.env.CUSTOMER_MEDIA_DIR;
  process.env.CUSTOMER_MEDIA_DIR = mediaDirectory;

  const app = express();
  app.use('/api/data', dataRoutes);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await fs.rm(mediaDirectory, { recursive: true, force: true });
    if (previousMediaDirectory === undefined) delete process.env.CUSTOMER_MEDIA_DIR;
    else process.env.CUSTOMER_MEDIA_DIR = previousMediaDirectory;
  });

  const image = Buffer.from('synthetic image for upload test');
  const form = new FormData();
  form.append('tipo', 'foto-casa');
  form.append('archivo', new Blob([image], { type: 'image/png' }), 'casa.png');
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/data/clientes/archivos`, {
    method: 'POST',
    body: form,
  });
  const result = await response.json();

  assert.equal(response.status, 201);
  assert.match(result.url, /^\/customers\/clientes\/foto-casa\/[\w-]+\.png$/);
  const saved = await fs.readFile(path.join(mediaDirectory, ...result.url.slice('/customers/'.length).split('/')));
  assert.deepEqual(saved, image);
});

test('client photo upload rejects non-image content', async t => {
  const mediaDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'orca-client-photo-'));
  const previousMediaDirectory = process.env.CUSTOMER_MEDIA_DIR;
  process.env.CUSTOMER_MEDIA_DIR = mediaDirectory;

  const app = express();
  app.use('/api/data', dataRoutes);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await fs.rm(mediaDirectory, { recursive: true, force: true });
    if (previousMediaDirectory === undefined) delete process.env.CUSTOMER_MEDIA_DIR;
    else process.env.CUSTOMER_MEDIA_DIR = previousMediaDirectory;
  });

  const form = new FormData();
  form.append('tipo', 'foto-casa');
  form.append('archivo', new Blob(['not an image'], { type: 'text/plain' }), 'nota.txt');
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/data/clientes/archivos`, {
    method: 'POST',
    body: form,
  });

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'Selecciona una imagen válida para el documento.' });
  assert.deepEqual(await fs.readdir(mediaDirectory), []);
});

test('contract document upload stores the image under the contracts folder', async t => {
  const mediaDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'orca-contract-photo-'));
  const previousMediaDirectory = process.env.CUSTOMER_MEDIA_DIR;
  process.env.CUSTOMER_MEDIA_DIR = mediaDirectory;

  const app = express();
  app.use('/api/data', dataRoutes);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await fs.rm(mediaDirectory, { recursive: true, force: true });
    if (previousMediaDirectory === undefined) delete process.env.CUSTOMER_MEDIA_DIR;
    else process.env.CUSTOMER_MEDIA_DIR = previousMediaDirectory;
  });

  const image = Buffer.from('synthetic ine image');
  const form = new FormData();
  form.append('tipo', 'ine-frente');
  form.append('archivo', new Blob([image], { type: 'image/jpeg' }), 'ine.jpg');
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/data/contratos/archivos`, {
    method: 'POST',
    body: form,
  });
  const result = await response.json();

  assert.equal(response.status, 201);
  assert.match(result.url, /^\/customers\/contratos\/ine-frente\/[\w-]+\.jpg$/);
  const saved = await fs.readFile(path.join(mediaDirectory, ...result.url.slice('/customers/'.length).split('/')));
  assert.deepEqual(saved, image);
});

test('contract document upload rejects an unknown document type', async t => {
  const mediaDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'orca-contract-photo-'));
  const previousMediaDirectory = process.env.CUSTOMER_MEDIA_DIR;
  process.env.CUSTOMER_MEDIA_DIR = mediaDirectory;

  const app = express();
  app.use('/api/data', dataRoutes);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await fs.rm(mediaDirectory, { recursive: true, force: true });
    if (previousMediaDirectory === undefined) delete process.env.CUSTOMER_MEDIA_DIR;
    else process.env.CUSTOMER_MEDIA_DIR = previousMediaDirectory;
  });

  const form = new FormData();
  form.append('tipo', '../../etc');
  form.append('archivo', new Blob(['synthetic'], { type: 'image/png' }), 'x.png');
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/data/contratos/archivos`, {
    method: 'POST',
    body: form,
  });

  assert.equal(response.status, 400);
  assert.deepEqual(await fs.readdir(mediaDirectory), []);
});