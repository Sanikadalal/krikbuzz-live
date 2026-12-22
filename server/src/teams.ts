import type { Team } from './types.js';

// Fictional sides. Real names are not used so no player or club rights are touched.
export const TEAMS: Record<string, Team> = {
  KOC: {
    code: 'KOC',
    name: 'Kochi Tides',
    short: 'Tides',
    batters: [
      'Sam Thomas', 'Kabir Das', 'Arjun Menon', 'Vivek Nair', 'Dev Kurian', 'Rohan Pillai',
      'Joel Mathew', 'Neeraj Pai', 'Anand Varma', 'Suresh Iyer', 'Ravi Kutty',
    ],
    bowlers: ['Joel Mathew', 'Neeraj Pai', 'Anand Varma', 'Suresh Iyer', 'Ravi Kutty'],
    keeper: 'Kabir Das',
    fielders: ['Sam Thomas', 'Arjun Menon', 'Vivek Nair', 'Dev Kurian', 'Rohan Pillai'],
  },
  NAG: {
    code: 'NAG',
    name: 'Nagpur Comets',
    short: 'Comets',
    batters: [
      'Karan Bhosale', 'Yash Deshmukh', 'Ishan Wagh', 'Sahil Kulkarni', 'Pranav Jadhav', 'Tanmay Gokhale',
      'Aditya Rao', 'Nikhil Joshi', 'Imran Shah', 'Tushar Patil', 'Om Salvi',
    ],
    bowlers: ['Aditya Rao', 'Nikhil Joshi', 'Imran Shah', 'Tushar Patil', 'Om Salvi'],
    keeper: 'Pranav Jadhav',
    fielders: ['Karan Bhosale', 'Yash Deshmukh', 'Ishan Wagh', 'Sahil Kulkarni', 'Tanmay Gokhale'],
  },
};

export const surname = (full: string): string => full.split(' ').slice(-1)[0] ?? full;

/** Team code that bats in a given innings of a game (odd = batFirst). */
export function battingTeam(batFirst: string, homeCode: string, awayCode: string, innings: number): string {
  const other = batFirst === homeCode ? awayCode : homeCode;
  return innings % 2 === 1 ? batFirst : other;
}
