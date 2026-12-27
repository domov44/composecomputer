import TextTextSection from "../block/SectionTextText";
export default function ComponentAdapter({ data, typename }) {
    console.log('data', data)
    console.log('typename', typename)
    switch (typename) {
        case 'BlocksContentSectionTextTextLayout':
            return (
                <TextTextSection
                    left={data.left}
                    right={data.right}
                />
            );
        default:
            return null;
    }
}
