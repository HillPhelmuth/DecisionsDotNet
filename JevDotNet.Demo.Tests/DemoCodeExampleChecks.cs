using System.Collections.Immutable;
using JevDotNet.Demo.Services;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;

/// <summary>
/// Compiles every "View C# example" snippet as a console program against the DecisionsDotNet and
/// ExtractionsDotNet packages the demo references, so the docs on each page can't drift from the API.
/// </summary>
public sealed class DemoCodeExampleChecks
{
    private const string ExperimentalId = "DECISIONS002";

    // The implicit usings of a default console project.
    private const string GlobalUsings = """
        global using System;
        global using System.Collections.Generic;
        global using System.IO;
        global using System.Linq;
        global using System.Net.Http;
        global using System.Threading;
        global using System.Threading.Tasks;
        """;

    private static readonly Lazy<ImmutableArray<MetadataReference>> References = new(() =>
        ((string)AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES")!)
            .Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries)
            .Select(path => (MetadataReference)MetadataReference.CreateFromFile(path))
            .ToImmutableArray());

    public static TheoryData<string> Names => new(DemoCodeExamples.All.Keys);

    [Theory]
    [MemberData(nameof(Names))]
    public void ExampleCompiles(string name)
    {
        var errors = Compile(DemoCodeExamples.All[name], suppressExperimental: true)
            .Where(diagnostic => diagnostic.Severity == DiagnosticSeverity.Error)
            .Select(diagnostic => diagnostic.ToString())
            .ToArray();

        Assert.True(errors.Length == 0, $"{name} does not compile:\n{string.Join("\n", errors)}");
    }

    [Theory]
    [MemberData(nameof(Names))]
    public void ExampleMentionsExperimentalOptInWhenItNeedsOne(string name)
    {
        var code = DemoCodeExamples.All[name];
        var usesExperimental = Compile(code, suppressExperimental: false).Any(diagnostic => diagnostic.Id == ExperimentalId);

        Assert.True(usesExperimental == code.Contains(ExperimentalId, StringComparison.Ordinal),
            usesExperimental
                ? $"{name} uses an experimental API, so it should tell readers to add {ExperimentalId} to NoWarn."
                : $"{name} mentions {ExperimentalId} but uses no experimental API.");
    }

    [Fact]
    public void EveryScenarioHasAnExample()
    {
        foreach (var scenario in DemoScenarioCatalog.All)
            Assert.NotNull(DemoCodeExamples.ForScenario(scenario.Slug));
    }

    private static ImmutableArray<Diagnostic> Compile(string code, bool suppressExperimental)
    {
        var parse = new CSharpParseOptions(LanguageVersion.Latest);
        var options = new CSharpCompilationOptions(OutputKind.ConsoleApplication, nullableContextOptions: NullableContextOptions.Enable);
        if (suppressExperimental)
            options = options.WithSpecificDiagnosticOptions(new Dictionary<string, ReportDiagnostic> { [ExperimentalId] = ReportDiagnostic.Suppress });

        var compilation = CSharpCompilation.Create("Example",
            [CSharpSyntaxTree.ParseText(GlobalUsings, parse), CSharpSyntaxTree.ParseText(code, parse)],
            References.Value, options);
        return compilation.GetDiagnostics(TestContext.Current.CancellationToken);
    }
}
