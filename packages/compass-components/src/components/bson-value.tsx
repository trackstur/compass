import React, { useMemo } from 'react';
import type { TypeCastMap, TypeCastTypes } from 'hadron-type-checker';
import TypeChecker, {
  uuidHexToString,
  reverseJavaUUIDBytes,
  reverseCSharpUUIDBytes,
} from 'hadron-type-checker';
import type { Element as HadronElementType } from 'hadron-document';
import { Binary } from 'bson';
import type { DBRef } from 'bson';
import { stringify } from 'mongodb-query-parser';
import { variantColors } from '@leafygreen-ui/code';

import { Icon, Link, Tooltip } from './leafygreen';
import { palette } from '@leafygreen-ui/palette';
import { spacing } from '@leafygreen-ui/tokens';
import { css, cx } from '@leafygreen-ui/emotion';
import type { Theme } from '../hooks/use-theme';
import { Themes, useDarkMode } from '../hooks/use-theme';
import { useLegacyUUIDDisplayContext } from './document-list/legacy-uuid-format-context';

// The document list view shows a schema preview tooltip for Object fields;
// beyond this many top-level keys we collapse the rest into a "N more
// fields" line to keep the tooltip from growing unbounded.
const MAX_SCHEMA_PREVIEW_FIELDS = 20;

// Same idea, but for the value preview tooltip shown for Array fields.
const MAX_ARRAY_PREVIEW_ITEMS = 20;

type ValueProps =
  | {
      [type in keyof TypeCastMap]: { type: type; value: TypeCastMap[type] };
    }[keyof TypeCastMap]
  | { type: 'DBRef'; value: DBRef };

function truncate(str: string, length = 70): string {
  const truncated = str.slice(0, length);
  return length < str.length ? `${truncated}…` : str;
}

// Field names (unlike values) are most identifiable by their start and end
// (e.g. common prefixes/suffixes like `user_` or `_at`), so we truncate the
// middle instead of the end once they exceed this length. Kept short enough
// that the result always fits next to the type label inside the schema
// preview tooltip, which has a fixed max-width (see schemaPreviewFieldName).
function truncateMiddle(str: string, length = 20): string {
  if (str.length <= length) {
    return str;
  }
  const charsToKeep = length - 1; // reserve one character for the ellipsis
  const prefixLength = Math.ceil(charsToKeep / 2);
  const suffixLength = Math.floor(charsToKeep / 2);
  return `${str.slice(0, prefixLength)}…${str.slice(
    str.length - suffixLength
  )}`;
}

type ValueTypes = ValueProps['type'];

type PropsByValueType<V extends ValueTypes> = Omit<
  Extract<ValueProps, { type: V }>,
  'type'
>;

const VALUE_COLOR_BY_THEME_AND_TYPE: Record<
  Theme,
  Partial<Record<ValueTypes, string>>
> = {
  [Themes.Dark]: {
    Int32: variantColors.dark[9],
    Double: variantColors.dark[9],
    Decimal128: variantColors.dark[9],
    Date: variantColors.dark[9],
    Boolean: variantColors.dark[10],
    String: variantColors.dark[7],
    ObjectId: variantColors.dark[5],
  },
  [Themes.Light]: {
    Int32: variantColors.light[9],
    Double: variantColors.light[9],
    Decimal128: variantColors.light[9],
    Date: variantColors.light[9],
    Boolean: variantColors.light[10],
    String: variantColors.light[7],
    ObjectId: variantColors.light[5],
  },
} as const;

const bsonValue = css({
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
});

const bsonValuePrewrap = css({
  whiteSpace: 'pre-wrap',
});

export const BSONValueContainer: React.FunctionComponent<
  React.HTMLProps<HTMLDivElement> & {
    type?: ValueTypes;
    chidren?: React.ReactChildren;
  }
> = ({ type, children, className, ...props }) => {
  const darkMode = useDarkMode();
  const colorStyle = useMemo(() => {
    if (!type) {
      return;
    }
    return {
      color:
        VALUE_COLOR_BY_THEME_AND_TYPE[darkMode ? Themes.Dark : Themes.Light][
          type
        ],
    };
  }, [type, darkMode]);

  return (
    <div
      {...props}
      className={cx(
        className,
        bsonValue,
        type === 'String' && bsonValuePrewrap,
        `element-value element-value-is-${
          type ? type.toLowerCase() : 'unknown'
        }`
      )}
      style={colorStyle}
    >
      {children}
    </div>
  );
};

const nonSelectable = css({
  userSelect: 'none',
});

const encryptedHelpLinkStyle = css({
  color: 'inherit',
  marginLeft: spacing[100],
});

const ObjectIdValue: React.FunctionComponent<PropsByValueType<'ObjectId'>> = ({
  value,
}) => {
  const stringifiedValue = useMemo(() => {
    return String(value);
  }, [value]);

  return (
    <BSONValueContainer type="ObjectId" title={stringifiedValue}>
      <span className={nonSelectable}>ObjectId(&apos;</span>
      {stringifiedValue}
      <span className={nonSelectable}>&apos;)</span>
    </BSONValueContainer>
  );
};

const toLegacyJavaUUID = ({ value }: PropsByValueType<'Binary'>) => {
  const hex = value.toString('hex');
  const reversedHex = reverseJavaUUIDBytes(hex);
  return "LegacyJavaUUID('" + uuidHexToString(reversedHex) + "')";
};

const toLegacyCSharpUUID = ({ value }: PropsByValueType<'Binary'>) => {
  const hex = value.toString('hex');
  const reversedHex = reverseCSharpUUIDBytes(hex);
  return "LegacyCSharpUUID('" + uuidHexToString(reversedHex) + "')";
};

const toLegacyPythonUUID = ({ value }: PropsByValueType<'Binary'>) => {
  const hex = value.toString('hex');
  return "LegacyPythonUUID('" + uuidHexToString(hex) + "')";
};

// Binary sub_type 3.
const LegacyUUIDValue: React.FunctionComponent<PropsByValueType<'Binary'>> = (
  bsonValue
) => {
  const legacyUUIDDisplayEncoding = useLegacyUUIDDisplayContext();

  const stringifiedValue = useMemo(() => {
    // UUID must be exactly 16 bytes.
    if (bsonValue.value.buffer.length === 16) {
      try {
        if (legacyUUIDDisplayEncoding === 'LegacyJavaUUID') {
          return toLegacyJavaUUID(bsonValue);
        } else if (legacyUUIDDisplayEncoding === 'LegacyCSharpUUID') {
          return toLegacyCSharpUUID(bsonValue);
        } else if (legacyUUIDDisplayEncoding === 'LegacyPythonUUID') {
          return toLegacyPythonUUID(bsonValue);
        }
      } catch {
        // Ignore errors and fallback to the raw representation.
        // The UUID conversion can fail if the binary data is not a valid UUID.
      }
    }

    // Raw, no encoding.
    return `Binary.createFromBase64('${truncate(
      bsonValue.value.toString('base64'),
      100
    )}', ${bsonValue.value.sub_type})`;
  }, [legacyUUIDDisplayEncoding, bsonValue]);

  return (
    <BSONValueContainer type="Binary" title={stringifiedValue}>
      {stringifiedValue}
    </BSONValueContainer>
  );
};

// UUID value component for UUID type (Binary subtype 4)
const UUIDValue: React.FunctionComponent<PropsByValueType<'UUID'>> = ({
  value,
}) => {
  const stringifiedValue = useMemo(() => {
    // During editing, value might be a string
    if (typeof value === 'string') {
      return value;
    }
    if (!value || !value.buffer) {
      return String(value);
    }
    try {
      // Try to get the pretty hex version of the UUID
      return value.toUUID().toString();
    } catch {
      // If uuid is not following the uuid format (e.g., not exactly 16 bytes),
      // converting it to UUID will fail. We don't want the UI to fail rendering
      // it and instead will just display the "unformatted" hex value.
      return value.toString('hex');
    }
  }, [value]);

  return (
    <BSONValueContainer type="Binary" title={stringifiedValue}>
      <span className={nonSelectable}>UUID(&apos;</span>
      {stringifiedValue}
      <span className={nonSelectable}>&apos;)</span>
    </BSONValueContainer>
  );
};

// Legacy Java UUID value component
const LegacyJavaUUIDValue: React.FunctionComponent<
  PropsByValueType<'LegacyJavaUUID'>
> = ({ value }) => {
  const stringifiedValue = useMemo(() => {
    // During editing, value might be a string
    if (typeof value === 'string') {
      return `LegacyJavaUUID('${value}')`;
    }
    if (!value || !value.buffer) {
      return String(value);
    }
    return toLegacyJavaUUID({ value });
  }, [value]);

  return (
    <BSONValueContainer type="Binary" title={stringifiedValue}>
      {stringifiedValue}
    </BSONValueContainer>
  );
};

// Legacy C# UUID value component
const LegacyCSharpUUIDValue: React.FunctionComponent<
  PropsByValueType<'LegacyCSharpUUID'>
> = ({ value }) => {
  const stringifiedValue = useMemo(() => {
    // During editing, value might be a string
    if (typeof value === 'string') {
      return `LegacyCSharpUUID('${value}')`;
    }
    if (!value || !value.buffer) {
      return String(value);
    }
    return toLegacyCSharpUUID({ value });
  }, [value]);

  return (
    <BSONValueContainer type="Binary" title={stringifiedValue}>
      {stringifiedValue}
    </BSONValueContainer>
  );
};

// Legacy Python UUID value component
const LegacyPythonUUIDValue: React.FunctionComponent<
  PropsByValueType<'LegacyPythonUUID'>
> = ({ value }) => {
  const stringifiedValue = useMemo(() => {
    // During editing, value might be a string
    if (typeof value === 'string') {
      return `LegacyPythonUUID('${value}')`;
    }
    if (!value || !value.buffer) {
      return String(value);
    }
    return toLegacyPythonUUID({ value });
  }, [value]);

  return (
    <BSONValueContainer type="Binary" title={stringifiedValue}>
      {stringifiedValue}
    </BSONValueContainer>
  );
};

const BinaryValue: React.FunctionComponent<PropsByValueType<'Binary'>> = ({
  value,
}) => {
  const { stringifiedValue, title, additionalHints } = useMemo(() => {
    if (value.sub_type === Binary.SUBTYPE_ENCRYPTED) {
      return {
        stringifiedValue: '*********',
        title: 'Encrypted',
        additionalHints: (
          <Link
            className={encryptedHelpLinkStyle}
            hideExternalIcon={true}
            href="https://www.mongodb.com/docs/compass/current/in-use-encryption-tutorial/"
            aria-label="Compass In-Use Encryption documentation"
            title="Compass In-Use Encryption documentation"
            data-testid="bson-value-in-use-encryption-docs-link"
          >
            <Icon size="small" glyph="QuestionMarkWithCircle"></Icon>
          </Link>
        ),
      };
    }
    if (value.sub_type === Binary.SUBTYPE_UUID) {
      let uuid: string;
      try {
        // Try to get the pretty hex version of the UUID
        uuid = value.toUUID().toString();
      } catch {
        // If uuid is not following the uuid format converting it to UUID will
        // fail, we don't want the UI to fail rendering it and instead will
        // just display "unformatted" hex value of the binary whatever it is
        uuid = value.toString('hex');
      }

      return { stringifiedValue: `UUID('${uuid}')` };
    }
    if (value.sub_type === Binary.SUBTYPE_VECTOR) {
      const vectorType = value.buffer[0];
      if (vectorType === Binary.VECTOR_TYPE.Int8) {
        const truncatedSerializedBuffer = truncate(
          value.toInt8Array().slice(0, 100).join(', '),
          100
        );
        return {
          stringifiedValue: `Binary.fromInt8Array(new Int8Array([${truncatedSerializedBuffer}]))`,
        };
      } else if (vectorType === Binary.VECTOR_TYPE.Float32) {
        const truncatedSerializedBuffer = truncate(
          [...value.toFloat32Array().slice(0, 100)]
            // Using a limited precision and removing trailing zeros for better displaying
            .map((num) => num.toPrecision(8).replace(/\.?0+$/, ''))
            .join(', '),
          100
        );
        return {
          stringifiedValue: `Binary.fromFloat32Array(new Float32Array([${truncatedSerializedBuffer}]))`,
        };
      } else if (vectorType === Binary.VECTOR_TYPE.PackedBit) {
        const truncatedSerializedBuffer = truncate(
          value.toPackedBits().slice(0, 100).join(', '),
          100
        );
        return {
          stringifiedValue: `Binary.fromPackedBits(new Uint8Array([${truncatedSerializedBuffer}]))`,
        };
      }
    }
    return {
      stringifiedValue: `Binary.createFromBase64('${truncate(
        value.toString('base64'),
        100
      )}', ${value.sub_type})`,
    };
  }, [value]);

  return (
    <BSONValueContainer type="Binary" title={title ?? stringifiedValue}>
      {stringifiedValue}
      {additionalHints}
    </BSONValueContainer>
  );
};

const CodeValue: React.FunctionComponent<PropsByValueType<'Code'>> = ({
  value,
}) => {
  const stringifiedValue = useMemo(() => {
    return `Code('${String(value.code)}'${
      value.scope ? `, ${JSON.stringify(value.scope)}` : ''
    })`;
  }, [value.code, value.scope]);

  return (
    <BSONValueContainer type="Code" title={stringifiedValue}>
      {stringifiedValue}
    </BSONValueContainer>
  );
};

const DateValue: React.FunctionComponent<PropsByValueType<'Date'>> = ({
  value,
}) => {
  const stringifiedValue = useMemo(() => {
    try {
      return new Date(value).toISOString().replace('Z', '+00:00');
    } catch {
      return String(value);
    }
  }, [value]);

  return (
    <BSONValueContainer type="Date" title={stringifiedValue}>
      {stringifiedValue}
    </BSONValueContainer>
  );
};

const NumberValue: React.FunctionComponent<
  PropsByValueType<'Int32' | 'Double' | 'Int64' | 'Decimal128'> & {
    type: 'Int32' | 'Double' | 'Int64' | 'Decimal128';
  }
> = ({ type, value }) => {
  const stringifiedValue = useMemo(() => {
    return String(value.valueOf());
  }, [value]);

  return (
    <BSONValueContainer type={type} title={stringifiedValue}>
      {stringifiedValue}
    </BSONValueContainer>
  );
};

const StringValue: React.FunctionComponent<PropsByValueType<'String'>> = ({
  value,
}) => {
  const truncatedValue = useMemo(() => {
    return truncate(value, 70);
  }, [value]);

  return (
    <BSONValueContainer type="String" title={value}>
      &quot;{truncatedValue}&quot;
    </BSONValueContainer>
  );
};

const RegExpValue: React.FunctionComponent<PropsByValueType<'BSONRegExp'>> = ({
  value,
}) => {
  const stringifiedValue = useMemo(() => {
    return `/${value.pattern}/${value.options}`;
  }, [value.pattern, value.options]);

  return (
    <BSONValueContainer type="BSONRegExp" title={stringifiedValue}>
      {stringifiedValue}
    </BSONValueContainer>
  );
};

const TimestampValue: React.FunctionComponent<
  PropsByValueType<'Timestamp'>
> = ({ value }) => {
  const stringifiedValue = useMemo(() => {
    return `Timestamp({ t: ${value.getHighBits()}, i: ${value.getLowBits()} })`;
  }, [value]);

  return (
    <BSONValueContainer type="Timestamp" title={stringifiedValue}>
      {stringifiedValue}
    </BSONValueContainer>
  );
};

const KeyValue: React.FunctionComponent<{
  type: 'MinKey' | 'MaxKey';
}> = ({ type }) => {
  const stringifiedValue = useMemo(() => {
    return `${type}()`;
  }, [type]);

  return (
    <BSONValueContainer type={type} title={stringifiedValue}>
      {stringifiedValue}
    </BSONValueContainer>
  );
};

const DBRefValue: React.FunctionComponent<PropsByValueType<'DBRef'>> = ({
  value,
}) => {
  const stringifiedValue = useMemo(() => {
    return `DBRef('${value.collection}', ${stringify(value.oid)}${
      value?.db ? `, '${value.db}'` : ''
    })`;
  }, [value.collection, value.oid, value.db]);

  return (
    <BSONValueContainer type="DBRef" title={stringifiedValue}>
      {stringifiedValue}
    </BSONValueContainer>
  );
};

const SymbolValue: React.FunctionComponent<PropsByValueType<'BSONSymbol'>> = ({
  value,
}) => {
  const stringifiedValue = useMemo(() => {
    return `Symbol('${String(value)}')`;
  }, [value]);

  return (
    <BSONValueContainer type="BSONSymbol" title={stringifiedValue}>
      {stringifiedValue}
    </BSONValueContainer>
  );
};

const UnknownValue: React.FunctionComponent<{
  type: string;
  value: unknown;
}> = ({ value }) => {
  const stringifiedValue = useMemo(() => {
    return String(value);
  }, [value]);

  return (
    <BSONValueContainer title={stringifiedValue}>
      {stringifiedValue}
    </BSONValueContainer>
  );
};

const ArrayValue: React.FunctionComponent<PropsByValueType<'Array'>> = ({
  value,
}) => {
  const lengthString = useMemo(() => {
    return `(${value.length > 0 ? value.length : 'empty'})`;
  }, [value.length]);

  const items = useMemo(() => getArrayPreviewItems(value), [value]);

  if (items.length === 0) {
    return (
      <BSONValueContainer title={`Array ${lengthString}`}>
        Array {lengthString}
      </BSONValueContainer>
    );
  }

  const visibleItems = items.slice(0, MAX_ARRAY_PREVIEW_ITEMS);
  const moreCount = items.length - visibleItems.length;

  return (
    <Tooltip
      justify="start"
      trigger={<BSONValueContainer>Array {lengthString}</BSONValueContainer>}
    >
      <ArrayPreview items={visibleItems} moreCount={moreCount}></ArrayPreview>
    </Tooltip>
  );
};

type SchemaPreviewField = { key: string; type: string };

function isHadronElement(value: unknown): value is HadronElementType {
  return (
    typeof value === 'object' &&
    value !== null &&
    'currentKey' in value &&
    'currentType' in value
  );
}

function getContainerPreviewLabel(
  type: 'Array' | 'Object',
  item: unknown
): string {
  const count = isHadronElement(item)
    ? item.elements?.size ?? 0
    : Array.isArray(item)
    ? item.length
    : item && typeof item === 'object'
    ? Object.keys(item).length
    : 0;
  return `${type} (${count > 0 ? count : 'empty'})`;
}

type ArrayPreviewItem = { key: string; index: number } & (
  | { kind: 'container'; label: string }
  | { kind: 'value'; type: TypeCastTypes; value: unknown }
);

// Nested Array/Object items are collapsed to their count (e.g. "Object (3)")
// rather than expanded further, matching how top-level Array/Object fields
// collapse in the document list until explicitly hovered/expanded.
function getArrayPreviewItems(value: unknown[]): ArrayPreviewItem[] {
  return value.map((item, index) => {
    const type = isHadronElement(item)
      ? item.currentType
      : TypeChecker.type(item);
    const key = isHadronElement(item) ? item.uuid : String(index);

    if (type === 'Array' || type === 'Object') {
      return {
        key,
        index,
        kind: 'container',
        label: getContainerPreviewLabel(type, item),
      };
    }

    return {
      key,
      index,
      kind: 'value',
      type,
      value: isHadronElement(item) ? item.currentValue : item,
    };
  });
}

const arrayPreviewRow = css({
  display: 'flex',
  alignItems: 'baseline',
  gap: spacing[200],
  paddingTop: spacing[100],
  paddingBottom: spacing[100],
  '&:not(:first-child)': {
    borderTop: `0.8px solid ${palette.gray.dark1}`,
  },
});

const arrayPreviewIndex = css({
  color: palette.gray.light1,
  flexShrink: 0,
});

const ArrayPreview: React.FunctionComponent<{
  items: ArrayPreviewItem[];
  moreCount: number;
}> = ({ items, moreCount }) => {
  return (
    <div className={schemaPreviewContainer}>
      {items.map((item) => (
        <div key={item.key} className={arrayPreviewRow}>
          <span className={arrayPreviewIndex}>{item.index}</span>
          {item.kind === 'container' ? (
            <BSONValueContainer title={item.label}>
              {item.label}
            </BSONValueContainer>
          ) : (
            <BSONValue
              type={item.type as any}
              value={item.value as any}
            ></BSONValue>
          )}
        </div>
      ))}
      {moreCount > 0 && (
        <span className={schemaPreviewMoreFields}>
          {moreCount} more item{moreCount === 1 ? '' : 's'}
        </span>
      )}
    </div>
  );
};

// The document list view passes the child elements of an already-parsed
// hadron-document Object element (rather than a plain JS object) so that we
// don't have to re-derive types from raw values. Other callers may still
// pass a plain object, so we support both shapes here.
function getSchemaPreviewFields(value: unknown): SchemaPreviewField[] {
  if (Array.isArray(value)) {
    return value.filter(isHadronElement).map((element) => ({
      key: String(element.currentKey),
      type: element.currentType,
    }));
  }
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).map(
      ([key, fieldValue]) => ({
        key,
        type: TypeChecker.type(fieldValue),
      })
    );
  }
  return [];
}

const schemaPreviewContainer = css({
  display: 'flex',
  flexDirection: 'column',
  gap: spacing[100],
});

const schemaPreviewRow = css({
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: spacing[400],
});

const schemaPreviewFieldName = css({
  whiteSpace: 'nowrap',
  // truncateMiddle() already produces a fixed-length string, so this element
  // must never be flex-shrunk (which combined with overflow: hidden would
  // silently re-clip the computed "…" and suffix from the right).
  flexShrink: 0,
});

const schemaPreviewFieldType = css({
  whiteSpace: 'nowrap',
  color: palette.gray.light1,
});

const schemaPreviewMoreFields = css({
  fontStyle: 'italic',
  color: palette.gray.light1,
});

const ObjectSchemaPreview: React.FunctionComponent<{
  fields: SchemaPreviewField[];
  moreCount: number;
}> = ({ fields, moreCount }) => {
  return (
    <div className={schemaPreviewContainer}>
      {fields.map(({ key, type }) => (
        <div key={key} className={schemaPreviewRow}>
          <span className={schemaPreviewFieldName} title={key}>
            {truncateMiddle(key)}
          </span>
          <span className={schemaPreviewFieldType}>{type}</span>
        </div>
      ))}
      {moreCount > 0 && (
        <span className={schemaPreviewMoreFields}>
          {moreCount} more field{moreCount === 1 ? '' : 's'}
        </span>
      )}
    </div>
  );
};

const ObjectValue: React.FunctionComponent<{
  value: Record<string, unknown> | HadronElementType[];
}> = ({ value }) => {
  const fields = useMemo(() => getSchemaPreviewFields(value), [value]);

  const lengthString = useMemo(() => {
    return `(${fields.length > 0 ? fields.length : 'empty'})`;
  }, [fields.length]);

  if (fields.length === 0) {
    return (
      <BSONValueContainer title={`Object ${lengthString}`}>
        Object {lengthString}
      </BSONValueContainer>
    );
  }

  const visibleFields = fields.slice(0, MAX_SCHEMA_PREVIEW_FIELDS);
  const moreCount = fields.length - visibleFields.length;

  return (
    <Tooltip
      justify="start"
      trigger={<BSONValueContainer>Object {lengthString}</BSONValueContainer>}
    >
      <ObjectSchemaPreview
        fields={visibleFields}
        moreCount={moreCount}
      ></ObjectSchemaPreview>
    </Tooltip>
  );
};

const BSONValue: React.FunctionComponent<ValueProps> = (props) => {
  switch (props.type) {
    case 'ObjectId':
      return <ObjectIdValue value={props.value}></ObjectIdValue>;
    case 'Date':
      return <DateValue value={props.value}></DateValue>;
    case 'Binary':
      if (props.value.sub_type === Binary.SUBTYPE_UUID_OLD) {
        return <LegacyUUIDValue value={props.value}></LegacyUUIDValue>;
      }
      return <BinaryValue value={props.value}></BinaryValue>;
    case 'UUID':
      return <UUIDValue value={props.value}></UUIDValue>;
    case 'LegacyJavaUUID':
      return <LegacyJavaUUIDValue value={props.value}></LegacyJavaUUIDValue>;
    case 'LegacyCSharpUUID':
      return (
        <LegacyCSharpUUIDValue value={props.value}></LegacyCSharpUUIDValue>
      );
    case 'LegacyPythonUUID':
      return (
        <LegacyPythonUUIDValue value={props.value}></LegacyPythonUUIDValue>
      );
    case 'Int32':
    case 'Double':
      return <NumberValue type={props.type} value={props.value}></NumberValue>;
    case 'String':
      return <StringValue value={props.value}></StringValue>;
    case 'BSONRegExp':
      return <RegExpValue value={props.value}></RegExpValue>;
    case 'Code':
      return <CodeValue value={props.value}></CodeValue>;
    case 'MinKey':
    case 'MaxKey':
      return <KeyValue type={props.type}></KeyValue>;
    case 'DBRef':
      return <DBRefValue value={props.value}></DBRefValue>;
    case 'Timestamp':
      return <TimestampValue value={props.value}></TimestampValue>;
    case 'BSONSymbol':
      return <SymbolValue value={props.value}></SymbolValue>;
    case 'Array':
      return <ArrayValue value={props.value}></ArrayValue>;
    case 'Object':
      return <ObjectValue value={props.value}></ObjectValue>;
    default:
      return (
        <UnknownValue type={props.type} value={props.value}></UnknownValue>
      );
  }
};

export default BSONValue;
