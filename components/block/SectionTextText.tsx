import Link from "next/link";

interface TextContent {
    text: string;
}

interface ButtonContent {
    url: string;
    title: string;
    target?: string | null;
}

interface TextTextSectionProps {
    left: TextContent;
    right: TextContent & {
        button?: ButtonContent | null;
    };
}

const TextTextSection = ({ left, right }: TextTextSectionProps) => {
    const { button } = right;
    return (
        <section>
            <div>
                <div>
                    <div dangerouslySetInnerHTML={{ __html: left.text }} />
                </div>

                <div>
                    <div dangerouslySetInnerHTML={{ __html: right.text }} />

                    {button?.url && (
                        <Link
                            href={button.url}
                            target={button.target || undefined}
                            rel={button.target === "_blank" ? "noopener noreferrer" : undefined}
                        >
                            {button.title}
                        </Link>
                    )}
                </div>
            </div>
        </section>
    );
};

export default TextTextSection;
