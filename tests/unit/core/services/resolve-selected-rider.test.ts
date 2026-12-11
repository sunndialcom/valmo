import { describe, expect, it } from 'vitest';
import { resolveSelectedRider } from '~/core/services/closure/resolve-selected-rider';
import type { ClosureRider } from '~/core/ports/rider-repository';

describe('resolveSelectedRider', () => {
  it('resolves one exact selected rider name to its stable ID', () => {
    const riders: readonly ClosureRider[] = [
      { id: 123, name: 'Deepak Kumar' },
      { id: 456, name: 'Other Rider' },
    ];

    expect(resolveSelectedRider('Deepak Kumar', riders)).toEqual({
      status: 'resolved',
      userId: '123',
    });
  });

  it('rejects duplicate display names instead of guessing', () => {
    const riders: readonly ClosureRider[] = [
      { id: 123, name: 'Aryan Singh' },
      { id: 456, name: 'Aryan Singh' },
    ];

    expect(resolveSelectedRider('Aryan Singh', riders)).toEqual({
      status: 'ambiguous',
    });
  });

  it('reports no match for an empty or unknown selected name', () => {
    expect(resolveSelectedRider('Missing Rider', [])).toEqual({
      status: 'not-found',
    });
  });
});
