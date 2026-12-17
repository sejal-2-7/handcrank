# Roadmap

Each step is one sitting of at least three hours. It ends with something that
works, is tested, and can be seen. "Now" is measured on the starting version
with `npm run bench`. Where a goal is only a hope, it says so.

The rule for every step: the checker in `src/check` has to learn the new thing
too, from the printed sheets alone, and never by looking at the plan.

## 1. Smaller machines (4 to 5 hours)

The gears are right, but the boards are larger than they need to be. The
search keeps a few half built machines and drops the rest.

- **Now:** the five examples need 4,388 cm² of cardboard for each board. A
  search with far more patience found 4,103, but took up to 27 seconds. The
  board for three speeds did not shrink at all, because the lever is planned
  by a search of its own.
- **Done when:** the five need under 3,600 cm², each still within 5 seconds,
  and for machines of up to four sticks a slow, complete search agrees that
  nothing smaller exists.
- **See it:** old and new boards side by side on the page.

## 2. Two hands on one centre (4 to 5 hours)

A real clock has its hands on the same centre. That needs tubes that turn
around sticks, and gears that come back to where they started.

- **Now:** every stick goes through everything, so no two hands can share a
  centre.
- **Done when:** the clock has its three hands on one centre, the sheets show
  how to roll the tubes, and the checker turns all three without a jam.
- **See it:** a clock face on the page, with hands that keep the right time.

## 3. Back and forth (5 to 6 hours)

Draw a movement with a finger: up quickly, wait, down slowly. The program
cuts a wheel whose edge makes a lever follow it.

- **Now:** everything goes round.
- **Done when:** for 100 drawn movements the follower stays within 1 mm of the
  drawing, or the program says which part is too steep and why.
- **See it:** a cardboard bird that flaps, next to the curve that was drawn.

## 4. Say what would work (3 to 4 hours)

"Out of reach" does not help someone who knows nothing about gears.

- **Now:** 20 of 200 random wishes are refused. The message gives a reason,
  but not a way out.
- **Done when:** every refusal comes with the closest wish that can be made,
  proven by making it, and fewer than 10 of the 200 are refused.
- **See it:** two or three buttons under the message, each with a machine.

## 5. A gearbox like a real one (5 to 6 hours)

The swinging lever is easy to understand. Cars do it differently: all the
gears stay together, and a collar chooses which one is locked to the shaft.

- **Now:** one lever, 2 or 3 speeds, no reverse.
- **Done when:** 4 speeds and reverse on one lever, built from layers of
  cardboard. The checker finds no moment at which two speeds hold at once.
- **See it:** pick a gear on the page and watch the push take another road.

## 6. Can a hand turn it? (4 to 5 hours)

- **Now:** it knows shapes, not forces.
- **Done when:** it works out how hard the handle is to turn and which tooth
  carries the most, and agrees with sums done by hand for ten machines. The
  strength of cardboard is measured on real strips, not guessed.
- **See it:** teeth coloured by how hard they work, with a warning before a
  machine that would bend.

## 7. Learn it by guessing (3 to 4 hours)

- **Now:** it explains why a machine works, if you read it.
- **Done when:** the page asks first: which way will this one turn, and how
  fast? It picks the next question from the mistakes. Every answer is checked
  by turning the real machine.
- **See it:** ten questions that start with two gears and end with a gearbox.

## 8. The sky (5 to 6 hours)

- **Now:** one thing can be at most about 86 times slower than what drives it,
  and the moon in the example drifts by about one part in 3,700.
- **Done when:** the moon, the year and the visible planets on one board, each
  less than one day wrong after ten years, compared with published periods.
- **See it:** turn to any date, and see where everything stood.

## 9. Other ways to make it (3 to 4 hours)

- **Now:** paper and scissors.
- **Done when:** files for a laser cutter and for a 3D printer, where the line
  that the laser burns away and the width of the nozzle are allowed for. The
  checker reads those files too.
- **See it:** the same machine in three materials.

The first four come to 16 hours at the low end. All nine come to 36.
