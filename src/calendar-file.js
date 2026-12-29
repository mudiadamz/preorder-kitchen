// An .ics file (RFC 5545) that the calendar of a phone reads. Pure. The hours have no time zone in them ("floating"):
// nine o'clock in the kitchen is nine o'clock on her phone, as everywhere in this app.
import { dateOfDay, dayOf, inputFromMinute, minuteOf } from './dates.js';

const LONGEST = 75; // bytes of a line, by the rules of the format
const bytes = new TextEncoder();
const lengthOf = (text) => bytes.encode(text).length;

/**
 * events: [{ id, at, title, text }], at a moment. stamp: milliseconds, when the file is made. The same id in a later file
 * is the same event with its new hour, for a calendar that looks at it; the later file has the higher SEQUENCE.
 */
export function calendarFile(events, stamp) {
  const madeAt = `${new Date(stamp).toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Adam Mudianto//Preorder Kitchen//ID', 'CALSCALE:GREGORIAN',
    ...events.flatMap(({ id, at, title, text }) => [
      'BEGIN:VEVENT',
      `UID:${id}@preorder-kitchen`,
      `DTSTAMP:${madeAt}`,
      `SEQUENCE:${Math.floor(stamp / 60000)}`,
      `DTSTART:${stampOf(at)}`,
      'DURATION:PT15M', // it is there for its start; how long the work takes is in the text
      `SUMMARY:${escaped(title)}`,
      `DESCRIPTION:${escaped(text)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escaped(title)}`, 'TRIGGER:-PT15M', 'END:VALARM',
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ];
  return lines.map((line) => `${folded(line)}\r\n`).join('');
}

const stampOf = (moment) => `${dateOfDay(dayOf(moment))}T${inputFromMinute(minuteOf(moment))}00`.replace(/[-:]/g, '');

const escaped = (text) => text.replace(/[\\;,]/g, '\\$&').replace(/\r\n|\r|\n/g, '\\n');

/** A long line goes on in the next one behind a space; a letter of several bytes is never cut. */
function folded(line) {
  const parts = [''];
  let size = 0;
  for (const letter of line) {
    const more = lengthOf(letter);
    if (size + more > LONGEST) {
      parts.push(' ');
      size = 1;
    }
    parts[parts.length - 1] += letter;
    size += more;
  }
  return parts.join('\r\n');
}
