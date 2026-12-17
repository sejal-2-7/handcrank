/**
 * The machine, once it has been worked out. Everything that draws, prints or
 * explains it starts from here.
 */

/**
 * @typedef {import('../wish/wish.js').Wish} Wish
 * @typedef {import('../shape/stopgo.js').StopGo} StopGo
 *
 * @typedef {object} Axle   a stick that goes right through the machine
 * @property {string} name  a letter; H is the handle
 * @property {number} x     in mm, with y growing downwards
 * @property {number} y
 *
 * @typedef {object} Wheel  something glued to an axle
 * @property {number} axle  which one, counted from 0
 * @property {number} layer 0 is at the back
 * @property {'gear' | 'disc' | 'star'} kind
 * @property {number} teeth of a gear, or 0
 * @property {StopGo} [go]  for a disc and a star
 *
 * @typedef {object} Join   one wheel moving another
 * @property {number} driver  which wheel
 * @property {number} driven
 *
 * @typedef {object} Place  where the lever can be put
 * @property {string} name
 * @property {number} angle of the lever
 * @property {number} wheel the gear that is reached there
 *
 * @typedef {object} Lever
 * @property {number} pivot   the axle it swings around
 * @property {number} swing   the axle it carries
 * @property {number} arm     how long it is
 * @property {Place[]} places in the order the lever passes them
 * @property {number[]} rests angles between the places, where nothing is driven
 * @property {number} move    which wish it serves
 *
 * @typedef {object} Machine
 * @property {Wish} wish
 * @property {Axle[]} axles
 * @property {Wheel[]} wheels
 * @property {Join[]} joins    the joins that always hold, in the order the push travels, and those of the lever
 * @property {number[]} outs   the axle for each wish
 * @property {Lever} [lever]
 * @property {number} layers
 * @property {{ width: number, height: number }} board
 */

/** Cardboard rings keep the wheels at their height, so nothing may come closer to an axle than this. @param {number} axle thickness */
export const ringReach = (axle) => axle / 2 + 4;
/** Room between things that must not touch. */
export const GAP = 1.5;
/** Cardboard around the outside of everything. */
export const MARGIN = 12;
/** How far the lever sticks out past the axle it carries, to hold it by. */
export const GRIP = 30;
