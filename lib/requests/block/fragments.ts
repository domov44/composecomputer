export const BLOCK_SECTION_TEXT_TEXT = `
  ... on BlocksContentSectionTextTextLayout {
          __typename
          left {
            text
          }
          right {
            text
            button {
              title
              url
              target
            }
          }
        }
`;

export const BLOCK_HERO_MODEL = `
  ... on BlocksContentHeroModelLayout {
    eyebrow
    headline
    description
    model { node { mediaItemUrl } }
    modelAlt
    primaryLink { title url target }
    secondaryLink { title url target }
  }
`;

/* WPGraphQL returns 10 entries when no number is given. */
export const BLOCK_CARD_DEPTHS = `
  ... on BlocksContentCardDepthsLayout {
    title
    text
    cards(first: 20) { nodes { ... on Component { slug } } }
    firstCard(first: 1) { nodes { ... on Component { slug } } }
    models(first: 20) { nodes { ... on AiModel { slug } } }
    note
  }
`;

export const BLOCK_DEEP_BUILD = `
  ... on BlocksContentDeepBuildLayout {
    title
    text
    buildLink
    buttonLabel
    secondaryLink { title url target }
    note
  }
`;
