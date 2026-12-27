interface TextContent {
    text: string;
}

interface ButtonContent {
    url: string;
    title: string;
}

interface TextTextSectionProps {
    left: TextContent;
    right: TextContent & {
        button: ButtonContent;
    };
}

const TextTextSection = ({ left, right }: TextTextSectionProps) => {
    return (
        <section>
            <div>
                <div>
                    <div dangerouslySetInnerHTML={{ __html: left.text }} />
                </div>

                <div>
                    <div dangerouslySetInnerHTML={{ __html: right.text }} />

                    <a
                        href={right.button.url}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        {right.button.title}
                    </a>
                </div>
            </div>
        </section>
    );
};

export default TextTextSection;