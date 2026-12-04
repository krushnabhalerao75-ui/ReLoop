import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  hashPassword,
  parseAndVerifySessionToken,
  signEvidenceAccessToken,
  signSessionToken,
  verifyEvidenceAccessToken,
  verifyPassword,
} from '../../server/utils/crypto.ts';
import {
  parseValidatedBase64Image,
  safeResolveInside,
} from '../../server/utils/fileSecurity.ts';
import { FAKE_EXE_AS_PNG_DATA_URL, VALID_PNG_DATA_URL } from '../fixtures/helpers.ts';

describe('Security & Crypto Utilities', () => {
  it('hashes and verifies passwords with scrypt timing-safe check', () => {
    const hash = hashPassword('CampusPass#2026');
    assert.ok(hash.includes(':'));
    assert.notEqual(hash, 'CampusPass#2026');
    assert.equal(verifyPassword('CampusPass#2026', hash), true);
    assert.equal(verifyPassword('WrongPassword', hash), false);
  });

  it('signs and verifies session tokens bound to tenantId', () => {
    const token = signSessionToken('usr-123', 'student', 'met-iom');
    const parsed = parseAndVerifySessionToken(token, 'met-iom');
    assert.ok(parsed);
    assert.equal(parsed.uid, 'usr-123');
    assert.equal(parsed.role, 'student');
    assert.equal(parsed.tenantId, 'met-iom');

    // Cross-tenant token rejected
    assert.equal(parseAndVerifySessionToken(token, 'other-college'), null);

    // Tampered token rejected
    const tampered = `${token.slice(0, -2)}xx`;
    assert.equal(parseAndVerifySessionToken(tampered, 'met-iom'), null);
  });

  it('binds short-lived evidence access tokens to verificationId and tenantId', () => {
    const { token } = signEvidenceAccessToken('ver-99', 'admin', 'met-iom');
    assert.ok(verifyEvidenceAccessToken(token, 'ver-99', 'met-iom'));
    assert.equal(verifyEvidenceAccessToken(token, 'ver-other', 'met-iom'), null);
    assert.equal(verifyEvidenceAccessToken(token, 'ver-99', 'other-tenant'), null);
  });

  it('validates real image magic bytes and rejects disguised executables', () => {
    const valid = parseValidatedBase64Image(VALID_PNG_DATA_URL);
    assert.ok(valid);
    assert.equal(valid.mime, 'image/png');
    assert.equal(valid.ext, 'png');

    const disguised = parseValidatedBase64Image(FAKE_EXE_AS_PNG_DATA_URL);
    assert.equal(disguised, null);
  });

  it('blocks path traversal in safeResolveInside', () => {
    const base = path.resolve('/tmp/uploads');
    assert.equal(safeResolveInside(base, '../secret.png'), null);
    assert.equal(safeResolveInside(base, 'sub/file.png'), null);
    assert.ok(safeResolveInside(base, 'valid_file-1.png'));
  });
});
