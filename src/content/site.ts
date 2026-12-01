/**
 * Site-wide copy. The mission and core beliefs below are PLACEHOLDER text: the home page, header and
 * footer hide them until the "[Placeholder]" marker is gone (see `missionReady` and `beliefsReady`).
 */

export const siteConfig = {
  name: "Career Hub",
  tagline: "Find work that matters.",
  description:
    "UX design, product design and UX research roles, each summarized from its posting and linked to the original.",
};

const PLACEHOLDER = "[Placeholder]";

export const mission = {
  heading: "Our mission",
  statement:
    "[Placeholder] We exist to connect talented people with meaningful work, and to build a place where they can do the best work of their careers.",
};

export type Belief = { title: string; description: string };

export const coreBeliefs: Belief[] = [
  {
    title: "People first",
    description:
      "[Placeholder] Great outcomes come from people who feel trusted, supported, and challenged.",
  },
  {
    title: "Craft matters",
    description:
      "[Placeholder] We care about doing things well, in the details as much as the big picture.",
  },
  {
    title: "Transparency by default",
    description:
      "[Placeholder] We share context openly, including how we hire and how decisions get made.",
  },
  {
    title: "Always learning",
    description:
      "[Placeholder] We grow by staying curious, asking for feedback, and learning from mistakes.",
  },
];

/** True once the mission statement is real copy, not the placeholder. */
export const missionReady = !mission.statement.startsWith(PLACEHOLDER);
/** True once every core belief is real copy, not the placeholder. */
export const beliefsReady = coreBeliefs.length > 0 && coreBeliefs.every((b) => !b.description.startsWith(PLACEHOLDER));
