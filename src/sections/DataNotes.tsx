/**
 * Notes on the state of a town's data: what is missing, older than other towns' figures, taken from another document,
 * or odd in the source. The data repository writes them for readers, and they are shown word for word. The ones about
 * figures that the page leads with come first, apart from the smaller details.
 */

import type { ReactElement } from 'react';

import type { DataNote, DataNoteTopic, TownFacts } from '../data/townFacts.ts';

/** What each note's topic is called on the page. */
const TOPIC_NAMES: Record<DataNoteTopic, string> = {
  budget: 'Town budget',
  property_tax: 'Property tax',
  schools: 'Schools',
  debt: 'Debt',
  surplus: 'Surplus',
  condominiums: 'Condominiums',
  population: 'Population',
  income: 'Income',
  other: 'Other',
};

type DataNotesProps = {
  facts: TownFacts;
};

export function DataNotes({ facts }: DataNotesProps): ReactElement {
  const major = facts.dataNotes.filter((note) => note.importance === 'major');
  const minor = facts.dataNotes.filter((note) => note.importance === 'minor');

  return (
    <section>
      <h2>Notes on {facts.place}’s data</h2>
      {facts.dataNotes.length === 0 && (
        <p className="lede">No gaps or oddities have been noted in {facts.place}’s figures.</p>
      )}
      {major.length > 0 && (
        <>
          <h3>About the main figures</h3>
          <NoteList notes={major} />
        </>
      )}
      {minor.length > 0 && (
        <>
          <h3 className={major.length > 0 ? 'subsection' : undefined}>Smaller details</h3>
          <NoteList notes={minor} />
        </>
      )}
    </section>
  );
}

/** A list of notes, each led by its topic. */
function NoteList({ notes }: { notes: DataNote[] }): ReactElement {
  return (
    <ul className="data-notes">
      {notes.map((note) => (
        <li key={note.text}>
          <strong>{TOPIC_NAMES[note.topic]}:</strong> {note.text}
        </li>
      ))}
    </ul>
  );
}
