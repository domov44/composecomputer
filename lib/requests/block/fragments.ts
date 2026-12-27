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
    rotationHint
    primaryLink { title url target }
    secondaryLink { title url target }
  }
`;
