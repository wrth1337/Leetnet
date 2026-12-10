import { TournamentPage, tournamentMetadata } from '../tournament-page';

type Props = { params: Promise<{ id: string }> };

export const generateMetadata = ({ params }: Props) => tournamentMetadata(params);

export default function Page({ params }: Props) {
  return <TournamentPage params={params} tab="participants" />;
}
