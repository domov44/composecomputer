"use client"
console.log('test')
const TextTextSection = ({ left, right }) => {
    return (
        <section>
            <div>
                <div>
                    <div dangerouslySetInnerHTML={{ __html: left.text }} />
                </div>
                <div>
                    <div dangerouslySetInnerHTML={{ __html: right.text }} />
                    <a href={right.button.url} target={"_blank"}>
                        {right.button.title}
                    </a>
                </div>
            </div>
        </section>
    );
};

export default TextTextSection;