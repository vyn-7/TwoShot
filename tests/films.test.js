import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FILMS, getFilmById, isKnownFilmId } from '../src/films.js';

test('film ids are unique and Natural comes first', () => {
  const ids = FILMS.map((film) => film.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(FILMS[0].id, 'natural');
});

test('every film has a label and a canvas filter', () => {
  for (const film of FILMS) {
    assert.equal(typeof film.id, 'string');
    assert.ok(film.id.length > 0);
    assert.equal(typeof film.label, 'string');
    assert.ok(film.label.length > 0);
    assert.equal(typeof film.filter, 'string');
    assert.ok(film.filter.length > 0);
  }
});

test('only Natural is a no-op grade', () => {
  for (const film of FILMS) {
    if (film.id === 'natural') {
      assert.equal(film.filter, 'none');
      assert.equal(film.vignette, 0);
      assert.equal(film.grain, 0);
    } else {
      assert.notEqual(film.filter, 'none');
    }
  }
});

test('getFilmById resolves known films', () => {
  assert.equal(getFilmById('noir').id, 'noir');
  assert.equal(getFilmById('sepia').id, 'sepia');
});

test('unknown ids fall back to Natural', () => {
  assert.equal(getFilmById('not-a-film').id, 'natural');
  assert.equal(getFilmById(undefined).id, 'natural');
  assert.equal(getFilmById(null).id, 'natural');
  assert.equal(getFilmById(42).id, 'natural');
});

test('old look ids map onto the nearest film', () => {
  assert.equal(getFilmById('none').id, 'natural');
  assert.equal(getFilmById('gold').id, 'lagoon');
  assert.equal(getFilmById('amber').id, 'lagoon');
  assert.equal(getFilmById('moon').id, 'moonlight');
  // Names that survived the rename still resolve directly.
  assert.equal(getFilmById('chrome').id, 'chrome');
  assert.equal(getFilmById('faded').id, 'faded');
});

test('isKnownFilmId accepts current and legacy ids only', () => {
  assert.equal(isKnownFilmId('rose'), true);
  assert.equal(isKnownFilmId('none'), true);
  assert.equal(isKnownFilmId('gold'), true);
  assert.equal(isKnownFilmId('bogus'), false);
  assert.equal(isKnownFilmId(''), false);
  assert.equal(isKnownFilmId(null), false);
});
