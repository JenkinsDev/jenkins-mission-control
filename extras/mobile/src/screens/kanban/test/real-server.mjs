// Starts extras/kanban/server.mjs on a spare port with its own data folder,
// sends every api.ts call through the bridge's route check, and stops it.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkKanbanRoute } from '../../../../../bridge/src/server/kanban.mjs';
import { createKanbanApi, errorFrom } from '../api.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverPath = path.resolve(here, '../../../../../kanban/server.mjs');

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const port = await freePort();
  assert.notEqual(port, 4317, 'never use the real kanban port');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-kanban-real-'));
  let server = null;
  let serverLog = '';

  function rawRequest(method, pathname, body) {
    const route = checkKanbanRoute(method, pathname);
    return new Promise((resolve, reject) => {
      const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
      const headers = { Host: `127.0.0.1:${port}` };
      if (payload) {
        headers['content-type'] = 'application/json';
        headers['content-length'] = String(payload.length);
      }
      const req = http.request(
        { hostname: '127.0.0.1', port, path: route.path, method: route.method, headers },
        (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('error', reject);
          res.on('end', () => {
            const text = Buffer.concat(chunks).toString('utf8');
            let parsed = null;
            if (text.trim()) {
              try {
                parsed = JSON.parse(text);
              } catch {
                parsed = text;
              }
            }
            resolve({ status: res.statusCode ?? 0, body: parsed });
          });
        },
      );
      req.on('error', reject);
      if (payload) req.write(payload);
      req.end();
    });
  }

  try {
    server = spawn(process.execPath, [serverPath], {
      env: {
        ...process.env,
        MC_KANBAN_PORT: String(port),
        MC_KANBAN_DATA: dataDir,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    server.stdout.on('data', (chunk) => {
      serverLog += chunk.toString();
    });
    server.stderr.on('data', (chunk) => {
      serverLog += chunk.toString();
    });

    let healthy = false;
    for (let attempt = 0; attempt < 80; attempt += 1) {
      if (server.exitCode !== null) throw new Error(`server exited early: ${serverLog}`);
      try {
        const answer = await rawRequest('GET', '/health');
        if (answer.status === 200 && answer.body?.name === 'mc-kanban') {
          healthy = true;
          break;
        }
      } catch {
        // Not listening yet.
      }
      await wait(100);
    }
    if (!healthy) throw new Error(`server did not become healthy: ${serverLog}`);

    const api = createKanbanApi(rawRequest);

    const board = await api.createProject('Real Server Test');
    const projectId = board.project.id;
    assert.equal(board.columns.length, 3);
    assert.deepEqual(board.columns.map((column) => column.name), ['To do', 'In progress', 'Done']);
    const firstColumn = board.columns[0];

    const extra = await api.createColumn(projectId, 'Extra');
    const renamed = await api.updateColumn(extra.id, { name: 'Extra 2', position: 1, done: true });
    assert.equal(renamed.name, 'Extra 2');
    assert.equal(renamed.done, true);
    const withColumn = await api.getBoard(projectId);
    assert.deepEqual(withColumn.columns.map((column) => column.name), ['To do', 'Extra 2', 'In progress', 'Done']);
    await api.deleteColumn(extra.id);

    const first = await api.createCard(firstColumn.id, 'First card');
    assert.match(first.id, /^[A-Z][A-Z0-9]{1,5}-1$/);
    const edited = await api.updateCard(first.id, {
      title: 'First card edited',
      description: 'The edited body',
      rev: first.rev,
    });
    assert.equal(edited.rev, first.rev + 1);
    await assert.rejects(
      api.updateCard(first.id, { title: 'Stale edit', rev: first.rev }),
      (error) => {
        const problem = errorFrom(error);
        assert.equal(problem.code, 'conflict');
        assert.equal(problem.status, 409);
        assert.match(problem.message, /changed since you read it/i);
        return true;
      },
    );
    const afterConflict = await api.getCard(first.id);
    assert.equal(afterConflict.title, 'First card edited');

    const moved = await api.moveCard(first.id, board.columns[1].id);
    assert.equal(moved.column_id, board.columns[1].id);

    const second = await api.createCard(firstColumn.id, 'Second card');
    const link = await api.addLink('needs', second.id, first.id);
    assert.equal(link.kind, 'needs');
    assert.deepEqual((await api.getCard(second.id)).links.map((item) => item.id), [link.id]);
    await api.deleteLink(link.id);
    assert.deepEqual((await api.getCard(second.id)).links, []);

    const note = await api.addNote(first.id, 'you', 'First note');
    const updatedNote = await api.updateNote(note.id, 'First note edited');
    assert.equal(updatedNote.body, 'First note edited');
    const extraNote = await api.addNote(first.id, 'you', 'Temporary note');
    await api.deleteNote(extraNote.id);
    assert.deepEqual((await api.getCard(first.id)).notes.map((item) => item.id), [note.id]);

    await api.archiveCard(first.id);
    assert.equal((await api.getCard(first.id)).archived, true);
    const archivedBoard = await api.getBoard(projectId);
    assert.equal(archivedBoard.columns.flatMap((column) => column.cards).some((card) => card.id === first.id), false);
    assert.equal(archivedBoard.archived?.some((card) => card.id === first.id), true);
    await api.restoreCard(first.id);
    assert.equal((await api.getCard(first.id)).archived, false);

    const tempColumn = await api.createColumn(projectId, 'Temp');
    const tempCard = await api.createCard(tempColumn.id, 'Temp card');
    await api.deleteColumn(tempColumn.id, firstColumn.id);
    const afterColumnDelete = await api.getBoard(projectId);
    assert.equal(afterColumnDelete.columns.some((column) => column.id === tempColumn.id), false);
    assert.equal(
      afterColumnDelete.columns.find((column) => column.id === firstColumn.id)?.cards.some((card) => card.id === tempCard.id),
      true,
    );

    await api.deleteCard(second.id);
    await assert.rejects(api.getCard(second.id), (error) => errorFrom(error).code === 'not_found');

    const feature = await api.createFeature(projectId, 'feature-flow', 'Feature flow');
    assert.equal(feature.slug, 'feature-flow');
    assert.equal(feature.state, 'no_cards');
    await assert.rejects(api.createFeature(projectId, 'Not Kebab', 'Bad'), (error) => {
      assert.equal(errorFrom(error).code, 'invalid');
      assert.match(errorFrom(error).message, /kebab-case/);
      return true;
    });
    const linked = await api.setCardFeatures(first.id, ['feature-flow']);
    assert.deepEqual(linked.features, ['feature-flow']);
    const withFeature = await api.getBoard(projectId);
    assert.deepEqual(withFeature.features?.map((item) => item.slug), ['feature-flow']);
    assert.deepEqual(withFeature.features?.[0].cards, [first.id]);
    assert.deepEqual(
      withFeature.columns.flatMap((column) => column.cards).find((card) => card.id === first.id)?.features,
      ['feature-flow'],
    );
    const archivedFeature = await api.updateFeature(feature.id, { archived: true });
    assert.equal(archivedFeature.archived, true);
    const afterArchive = await api.getBoard(projectId);
    assert.deepEqual(afterArchive.features, []);
    assert.deepEqual(afterArchive.archived_features?.map((item) => item.slug), ['feature-flow']);
    await assert.rejects(api.setCardFeatures(first.id, ['feature-flow']), (error) => errorFrom(error).code === 'conflict');
    await api.updateFeature(feature.id, { archived: false });
    const restored = await api.getBoard(projectId);
    assert.deepEqual(restored.features?.[0].cards, [first.id]);
    assert.deepEqual((await api.setCardFeatures(first.id, [])).features, []);

    const updatedProject = await api.updateProject(projectId, {
      name: 'Renamed Project',
      folder: '/tmp/real-server-test',
    });
    assert.equal(updatedProject.name, 'Renamed Project');
    assert.equal(updatedProject.folder, '/tmp/real-server-test');
    await api.updateProject(projectId, { archived: true });
    const listed = await api.listProjects();
    assert.equal(listed.projects.find((project) => project.id === projectId)?.archived, true);
    await api.updateProject(projectId, { archived: false });
    await api.deleteProject(projectId);
    await assert.rejects(api.getBoard(projectId), (error) => errorFrom(error).code === 'not_found');


    console.log(`real-server api check passed on port ${port}`);
  } finally {
    if (server && server.exitCode === null) {
      const exited = new Promise((resolve) => server.once('exit', resolve));
      server.kill('SIGTERM');
      await Promise.race([exited, wait(5000)]);
      if (server.exitCode === null) {
        server.kill('SIGKILL');
        await exited;
      }
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
