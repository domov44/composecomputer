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
    autoRotate
    primaryLink { title url target }
    secondaryLink { title url target }
  }
`;
