import type { ClosureRider } from '~/core/ports/rider-repository';

export type RiderResolution =
  | { readonly status: 'resolved'; readonly userId: string }
  | { readonly status: 'not-found' }
  | { readonly status: 'ambiguous' };

export const resolveSelectedRider = (
  selectedName: string,
  riders: readonly ClosureRider[],
): RiderResolution => {
  const normalizedName = selectedName.trim().toLocaleLowerCase();
  if (!normalizedName) return { status: 'not-found' };

  const matches = riders.filter(
    (rider) => rider.name.trim().toLocaleLowerCase() === normalizedName,
  );
  if (matches.length === 0) return { status: 'not-found' };
  if (matches.length > 1) return { status: 'ambiguous' };
  const match = matches[0];
  return match
    ? { status: 'resolved', userId: String(match.id) }
    : { status: 'not-found' };
};
